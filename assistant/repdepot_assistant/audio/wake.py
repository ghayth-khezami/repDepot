"""Wake word "repDepot" spotted in a short transcript, whatever the script or accent:
"repDepot", "rep dépôt", "ريب ديبو", "رب ديبو", "راب ديبو", "يا ريب ديبو زيد كليان…".

Comparison is done on a phonetic key (Arabic transliterated, p→b, vowels unified, final t dropped)
over the first words only, so the wake word must open the sentence: this keeps shop chatter that
merely contains similar sounds from waking the assistant.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from rapidfuzz import fuzz

from ..backoffice.resolver import latin
from ..nlu.text import Tok, join_raw, tokenize

_TARGET = "ribdibo"
_THRESHOLD = 80.0
_LEADING = frozenset({"ya", "يا", "hey", "hé", "he", "ok", "okay", "salut", "aslema", "عسلامه", "allo", "الو"})


def phonetic(text: str) -> str:
    t = latin(text)
    t = t.replace("ou", "o").replace("p", "b").replace("v", "f")
    t = re.sub(r"[eé]", "i", t)
    t = re.sub(r"u", "o", t)
    t = re.sub(r"[^a-z]", "", t)
    t = re.sub(r"(.)\1+", r"\1", t)  # "repdeppo" → "repdepo"
    return t[:-1] if t.endswith("t") else t


@dataclass(frozen=True, slots=True)
class WakeResult:
    detected: bool
    rest: str = ""  # what was said after the wake word ("repDepot zid client" → "zid client")
    score: float = 0.0


def detect_wake(text: str) -> WakeResult:
    words: list[Tok] = [t for t in tokenize(text) if not t.is_sep]
    start = 0
    while start < len(words) and start < 2 and words[start].norm in _LEADING:
        start += 1
    best = WakeResult(False)
    for width in (1, 2, 3):
        window = words[start : start + width]
        if len(window) < width:
            break
        key = phonetic(" ".join(t.norm for t in window))
        if len(key) < 5:
            continue
        score = fuzz.ratio(key, _TARGET)
        if score >= _THRESHOLD and score > best.score:
            best = WakeResult(True, join_raw(words[start + width :]), score)
    return best
