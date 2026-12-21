"""Speech-to-text with CTranslate2 Whisper, on the server, with a Tunisian derja fine-tune.

Latency is the point here. ``faster-whisper``'s ``transcribe`` pads every clip to Whisper's 30 s window,
so a 3 s command costs a full 30 s encoder pass (4–5 s on a laptop CPU). CTranslate2 accepts shorter mel
inputs, so this module calls the model directly with the clip's real length plus a little silence:
measured 4.5 s → 0.5 s for the encoder on the same clip, same transcript. (whisper.cpp exposes the same
trick as ``audio_ctx``.)

- The model is loaded once at startup (in a worker thread) and shared by every session.
- Decoding runs in a thread behind a semaphore (1 at a time on a small VPS: the API keeps its CPU).
- Leading / trailing silence is trimmed; silence-only clips and Whisper's known hallucinations
  ("شكرا للمشاهدة", "Sous-titres…") are dropped.
"""

from __future__ import annotations

import asyncio
import logging
import re
import time
from dataclasses import dataclass
from typing import Any, Protocol

import numpy as np

from ..config import Settings

log = logging.getLogger(__name__)

SAMPLE_RATE = 16_000

# Biases decoding towards the back office vocabulary. Kept short and in Latin script: a long Arabic prompt
# made the model transliterate French words into Arabic letters ("كاتيقوري"), which the parser reads worse.
_PROMPT = "repDepot: client, déposant, produit, commande, catégorie, dinars."
# Text Whisper is known to invent on silence / noise.
_HALLUCINATIONS = re.compile(
    r"(ترجمة|اشتركوا|شكرا للمشاهدة|شكراً للمشاهدة|sous-titr|merci d'avoir regard|thanks for watching|"
    r"subscribe|amara\.org|نانسي قنقر)",
    re.IGNORECASE,
)
_MIN_RMS = 0.006  # below this the clip is silence: no decode at all
_WAKE_TOKENS = 40  # "repDepot" plus a short command said in the same breath
_PAD = np.zeros(SAMPLE_RATE // 2, dtype=np.float32)  # 0.5 s of silence on each side of the clip
_MAX_FRAMES = 3000  # Whisper's 30 s window (100 mel frames per second)


@dataclass(frozen=True, slots=True)
class Transcript:
    text: str
    seconds: float  # audio length
    took: float  # decode time


class Transcriber(Protocol):
    @property
    def ready(self) -> bool: ...

    async def transcribe(self, pcm: bytes, *, wake: bool = False) -> Transcript: ...


def pcm16_to_float(pcm: bytes) -> np.ndarray[Any, np.dtype[np.float32]]:
    if len(pcm) % 2:
        pcm = pcm[:-1]
    return np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0


def rms(audio: np.ndarray[Any, np.dtype[np.float32]]) -> float:
    return float(np.sqrt(np.mean(np.square(audio)))) if audio.size else 0.0


class WhisperTranscriber:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._model: Any = None
        self._features: Any = None
        self._prompt: list[int] = []
        self._eot = 0
        self._decode_text: Any = None
        self._sem = asyncio.Semaphore(max(1, settings.stt_max_concurrency))

    @property
    def ready(self) -> bool:
        return self._model is not None

    def load(self) -> None:
        from faster_whisper import WhisperModel  # heavy import: only when speech is enabled
        from faster_whisper.tokenizer import Tokenizer

        s = self._settings
        started = time.perf_counter()
        whisper = WhisperModel(
            s.stt_model,
            device=s.stt_device,
            compute_type=s.stt_compute_type,
            cpu_threads=s.stt_threads,
            num_workers=1,
        )
        tokenizer = Tokenizer(whisper.hf_tokenizer, True, task="transcribe", language=s.stt_language)
        # <|startofprev|> vocabulary <|startoftranscript|><|ar|><|transcribe|><|notimestamps|>
        self._prompt = [
            tokenizer.sot_prev,
            *tokenizer.encode(" " + _PROMPT),
            *tokenizer.sot_sequence,
            tokenizer.no_timestamps,
        ]
        self._eot = tokenizer.eot
        self._decode_text = tokenizer.decode
        self._features = whisper.feature_extractor
        self._model = whisper.model
        log.info("STT model %s loaded in %.1fs", s.stt_model, time.perf_counter() - started)
        # first inference allocates buffers: do it now, not on the admin's first sentence
        self._decode(np.zeros(SAMPLE_RATE, dtype=np.float32), wake=True)

    def _decode(self, audio: np.ndarray[Any, np.dtype[np.float32]], *, wake: bool) -> str:
        import ctranslate2

        audio = np.concatenate([_PAD, audio, _PAD])
        mel = self._features(audio)[:, :_MAX_FRAMES]
        frames = mel.shape[1] - mel.shape[1] % 2  # the encoder halves the length
        features = ctranslate2.StorageView.from_array(np.ascontiguousarray(mel[None, :, :frames]))
        seconds = audio.size / SAMPLE_RATE
        result = self._model.generate(
            features,
            [self._prompt],
            beam_size=1 if wake else self._settings.stt_beam_size,
            # ~5-7 tokens per spoken second in derja/French: the cap stops runaway repetition loops
            # (CTranslate2 counts the prompt in max_length)
            max_length=len(self._prompt) + (_WAKE_TOKENS if wake else min(220, int(9 * seconds) + 20)),
            repetition_penalty=1.05,
            return_scores=True,
            return_no_speech_prob=True,
            suppress_blank=True,
        )[0]
        if result.no_speech_prob > 0.75:
            return ""
        tokens = [t for t in result.sequences_ids[0] if t < self._eot]
        return clean(str(self._decode_text(tokens)))

    async def transcribe(self, pcm: bytes, *, wake: bool = False) -> Transcript:
        audio = trim_silence(pcm16_to_float(pcm))
        seconds = audio.size / SAMPLE_RATE
        if not self.ready or seconds < 0.25 or rms(audio) < _MIN_RMS:
            return Transcript("", seconds, 0.0)
        if wake and self._sem.locked():  # busy with a command: a wake clip is not worth queueing
            return Transcript("", seconds, 0.0)
        async with self._sem:
            started = time.perf_counter()
            text = await asyncio.to_thread(self._decode, audio, wake=wake)
            took = time.perf_counter() - started
        log.info("STT %s %.1fs audio → %.2fs: %r", "wake" if wake else "command", seconds, took, text)
        return Transcript(text, seconds, took)


def trim_silence(audio: np.ndarray[Any, np.dtype[np.float32]]) -> np.ndarray[Any, np.dtype[np.float32]]:
    """Cuts the quiet start / end (20 ms windows under a fraction of the clip's loudest part), keeping 200 ms."""
    win = SAMPLE_RATE // 50
    n = audio.size // win
    if n < 3:
        return audio
    energy = np.sqrt(np.mean(np.square(audio[: n * win].reshape(n, win)), axis=1))
    loud = np.flatnonzero(energy > max(_MIN_RMS, float(energy.max()) * 0.08))
    if loud.size == 0:
        return audio[:0]
    first = max(0, int(loud[0]) - 10) * win
    last = min(n, int(loud[-1]) + 11) * win
    return audio[first:last]


def clean(text: str) -> str:
    """Drops Whisper's hallucinations on noise and collapses repetition loops."""
    text = text.strip()
    if not text or _HALLUCINATIONS.search(text) or text.strip(" .،,") in _PROMPT:
        return ""
    words = text.split()
    if len(words) >= 8 and len(set(words)) <= len(words) // 4:  # "و عينيز و عينيز و عينيز…"
        return ""
    return " ".join(drop_restart(words))


def drop_restart(words: list[str]) -> list[str]:
    """Whisper sometimes starts the sentence again once it is done ("ajoute un produit … ajoute un produit"):
    a tail of 3+ words that repeats the opening is cut."""
    n = len(words)
    for i in range(max(3, n // 3), n - 2):
        tail = words[i:]
        if words[: len(tail)] == tail:
            return words[:i]
    return words


class DisabledTranscriber:
    """Speech off (ASSISTANT_STT_ENABLED=false or the model failed to load): typed text still works."""

    @property
    def ready(self) -> bool:
        return False

    async def transcribe(self, pcm: bytes, *, wake: bool = False) -> Transcript:
        return Transcript("", len(pcm) / 2 / SAMPLE_RATE, 0.0)
