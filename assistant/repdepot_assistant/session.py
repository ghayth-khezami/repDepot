"""One WebSocket connection = one admin conversation.

Tasks per connection:
- the receive loop (this coroutine): validates every frame, buffers audio, never blocks on work;
- one worker: decodes utterances and runs the dialogue, one job at a time, in order;
- one sender: the only writer of the socket (Starlette sockets must not be written concurrently).
Queues are bounded, so a client that floods the server gets an error instead of growing memory.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import time
from collections import deque
from dataclasses import asdict, dataclass, field
from typing import Any, Literal

from pydantic import ValidationError
from starlette.websockets import WebSocket, WebSocketDisconnect, WebSocketState

from . import protocol as proto
from .audio.stt import SAMPLE_RATE, Transcriber
from .audio.wake import detect_wake
from .backoffice import actions
from .backoffice.actions import ActionResult
from .backoffice.client import Backoffice, BackofficeError, Unreachable
from .backoffice.resolver import Resolver
from .config import Settings
from .dialogue.manager import DialogueManager, Fallback, Reply
from .dialogue.messages import say
from .nlu.text import Lang

log = logging.getLogger(__name__)

_BYTES_PER_SECOND = SAMPLE_RATE * 2


@dataclass(slots=True)
class _Job:
    kind: Literal["audio", "text", "choice", "field", "reset"]
    mode: str = "command"
    audio: bytes = b""
    text: str = ""
    name: str = ""
    at: float = field(default_factory=time.monotonic)  # when the clip / message arrived


class Session:
    def __init__(
        self,
        ws: WebSocket,
        *,
        settings: Settings,
        api: Backoffice,
        transcriber: Transcriber,
        fallback: Fallback | None = None,
    ) -> None:
        self.ws = ws
        self.settings = settings
        self.api = api
        self.transcriber = transcriber
        self.token = ""
        self.user: dict[str, Any] = {}
        self.resolver = Resolver(api, lambda: self.token)
        self.dialogue = DialogueManager(self.resolver, self._execute, fallback=fallback)
        self._outbox: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue(maxsize=64)
        self._jobs: asyncio.Queue[_Job] = asyncio.Queue(maxsize=4)
        # Wake clips do not queue: only the latest one waits (an older clip is stale), and any command,
        # typed text or button press drops it. The worker takes commands first.
        self._wake_clip: _Job | None = None
        self._work = asyncio.Event()
        self._woke_at = 0.0
        self._audio: bytearray | None = None
        self._audio_mode = "command"
        self._recent: deque[float] = deque()

    # ─────────────────────────────── lifecycle ───────────────────────────────

    async def run(self) -> None:
        await self.ws.accept()
        if not await self._authenticate():
            return
        sender = asyncio.create_task(self._sender(), name="ws-sender")
        worker = asyncio.create_task(self._worker(), name="ws-worker")
        try:
            await self._send({"type": "ready", "user": self.user, "speech": self.transcriber.ready})
            await self._receive_loop()
        except WebSocketDisconnect:
            pass
        finally:
            worker.cancel()
            with contextlib.suppress(asyncio.QueueFull):
                self._outbox.put_nowait(None)
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await asyncio.wait_for(sender, timeout=2)
            with contextlib.suppress(asyncio.CancelledError):
                await worker
            log.info("session closed for %s", self.user.get("email", "?"))

    async def _authenticate(self) -> bool:
        try:
            raw = await asyncio.wait_for(self.ws.receive_text(), timeout=self.settings.auth_timeout_seconds)
        except WebSocketDisconnect:
            return False  # the page closed or reloaded before authenticating
        except (TimeoutError, KeyError, RuntimeError):  # silence, or a binary frame first
            await self._close(proto.CLOSE_AUTH_TIMEOUT, "auth required")
            return False
        try:
            msg = proto.client_message.validate_json(raw)
        except ValidationError:
            await self._close(proto.CLOSE_UNAUTHORIZED, "unauthorized")
            return False
        if not isinstance(msg, proto.Auth) or not await self._check_token(msg.token):
            await self._close(proto.CLOSE_UNAUTHORIZED, "unauthorized")
            return False
        return True

    async def _check_token(self, token: str) -> bool:
        try:
            user = await self.api.me(token)
        except (BackofficeError, Unreachable):
            return False
        if user.get("role") != "ADMIN":
            return False
        self.token, self.user = token, {"id": user.get("id"), "email": user.get("email")}
        return True

    async def _close(self, code: int, reason: str) -> None:
        if self.ws.application_state != WebSocketState.DISCONNECTED:
            # the client may already be gone (RuntimeError / uvicorn's ClientDisconnected / OSError)
            with contextlib.suppress(Exception):
                await self.ws.close(code=code, reason=reason)

    # ─────────────────────────────── receiving ───────────────────────────────

    async def _receive_loop(self) -> None:
        while True:
            try:
                frame = await asyncio.wait_for(self.ws.receive(), timeout=self.settings.idle_timeout_seconds)
            except TimeoutError:
                await self._close(proto.CLOSE_IDLE, "idle")
                return
            if frame["type"] == "websocket.disconnect":
                return
            if frame.get("bytes") is not None:
                await self._on_audio(frame["bytes"])
            elif frame.get("text") is not None:
                await self._on_text(frame["text"])

    async def _on_audio(self, chunk: bytes) -> None:
        if self._audio is None:
            return  # frames after a cancel / outside an utterance: ignore
        limit = self.settings.wake_max_seconds if self._audio_mode == "wake" else self.settings.max_utterance_seconds
        if len(self._audio) + len(chunk) > limit * _BYTES_PER_SECOND:
            if self._audio_mode == "wake":  # long chatter is not a wake word
                self._audio = None
                return
            await self._queue(_Job("audio", mode="command", audio=bytes(self._audio)))
            self._audio = None
            return
        self._audio.extend(chunk)

    async def _on_text(self, raw: str) -> None:
        try:
            msg = proto.client_message.validate_json(raw)
        except ValidationError:
            await self._error("bad_message", "invalid message")
            return
        match msg:
            case proto.Ping():
                await self._send({"type": "pong"})
            case proto.Auth(token=token):
                if not await self._check_token(token):
                    await self._close(proto.CLOSE_UNAUTHORIZED, "unauthorized")
            case proto.UtteranceStart(mode=mode):
                self._audio, self._audio_mode = bytearray(), mode
            case proto.UtteranceCancel():
                self._audio = None
            case proto.UtteranceEnd():
                if self._audio is not None:
                    audio, self._audio = bytes(self._audio), None
                    await self._queue(_Job("audio", mode=self._audio_mode, audio=audio))
            case proto.Text(text=text):
                await self._queue(_Job("text", text=text))
            case proto.Choice(value=value):
                await self._queue(_Job("choice", text=value))
            case proto.FieldEdit(name=name, value=value):
                await self._queue(_Job("field", name=name, text=value))
            case proto.Reset():
                await self._queue(_Job("reset"))

    async def _queue(self, job: _Job) -> None:
        if job.kind == "audio" and job.mode == "wake":
            self._wake_clip = job  # replaces a clip still waiting
            self._work.set()
            return
        now = time.monotonic()
        while self._recent and now - self._recent[0] > 60:
            self._recent.popleft()
        if len(self._recent) >= self.settings.max_utterances_per_minute:
            await self._error("rate_limited", "too many requests")
            return
        self._recent.append(now)
        try:
            self._jobs.put_nowait(job)
        except asyncio.QueueFull:
            await self._error("busy", "still working on the previous request")
            return
        self._wake_clip = None  # the admin is already talking to the assistant
        self._work.set()

    # ─────────────────────────────── working ───────────────────────────────

    def _next_job(self) -> _Job | None:
        if not self._jobs.empty():
            return self._jobs.get_nowait()
        job, self._wake_clip = self._wake_clip, None
        return job

    async def _worker(self) -> None:
        while True:
            job = self._next_job()
            if job is None:
                self._work.clear()
                await self._work.wait()
                continue
            try:
                await self._run(job)
            except asyncio.CancelledError:
                raise
            except Exception:  # one failing request must not end the conversation
                log.exception("job %s failed", job.kind)
                await self._error("internal", say("api_unreachable", self.dialogue.lang))

    async def _run(self, job: _Job) -> None:
        dm = self.dialogue
        if job.kind == "reset":
            dm.draft = None
            return
        if job.kind == "choice":
            await self._reply(await dm.handle_choice(job.text))
            return
        if job.kind == "field":
            await self._reply(await dm.handle_field(job.name, job.text))
            return
        if job.kind == "text":
            await self._understand(job.text)
            return

        # audio
        wake = job.mode == "wake"
        if wake and job.at < self._woke_at:
            return  # recorded before the assistant woke up: stale
        if not wake:
            await self._send({"type": "busy", "stage": "transcribing"})
        heard = await self.transcriber.transcribe(job.audio, wake=wake)
        text = heard.text.strip()
        if wake:
            found = detect_wake(text)
            if not found.detected:
                await self._send({"type": "wake.miss"})
                return
            self._woke_at, self._wake_clip = time.monotonic(), None
            await self._send({"type": "wake"})
            rest = found.rest  # "repDepot, zid client…" in one breath
            if rest:
                await self._send({"type": "transcript", "text": rest})
                await self._send({"type": "busy", "stage": "thinking"})
                reply = await dm.handle_text(rest)
                if reply.state == "idle" and reply.text in (
                    say("out_of_scope", dm.lang),
                    say("not_understood", dm.lang),
                ):
                    # the end of a wake clip is often cut or noisy: just say "yes?" and listen
                    reply = Reply(say("wake", dm.lang), dm.lang, "asking", expect="")
                await self._reply(reply)
            return
        if not text:
            await self._reply(Reply(say("no_speech", dm.lang), dm.lang, "asking" if dm.draft else "idle"))
            return
        found = detect_wake(text)
        if found.detected:
            text = found.rest
            if not text:
                await self._reply(Reply(say("wake", dm.lang), dm.lang, "idle"))
                return
        await self._send({"type": "transcript", "text": text})
        await self._understand(text)

    async def _understand(self, text: str) -> None:
        await self._send({"type": "busy", "stage": "thinking"})
        await self._reply(await self.dialogue.handle_text(text))

    async def _execute(self, intent: str, slots: dict[str, Any], resolved: dict[str, Any], lang: Lang) -> ActionResult:
        return await actions.execute(
            intent, slots, resolved, api=self.api, resolver=self.resolver, token=self.token, lang=lang
        )

    # ─────────────────────────────── sending ───────────────────────────────

    async def _reply(self, reply: Reply) -> None:
        await self._send({"type": "reply", **asdict(reply)})

    async def _error(self, code: str, message: str) -> None:
        await self._send({"type": "error", "code": code, "message": message})

    async def _send(self, message: dict[str, Any]) -> None:
        try:
            self._outbox.put_nowait(message)
        except asyncio.QueueFull:
            log.warning("outbox full, dropping %s", message.get("type"))

    async def _sender(self) -> None:
        while (message := await self._outbox.get()) is not None:
            try:
                await self.ws.send_text(json.dumps(message, ensure_ascii=False, default=str))
            except (WebSocketDisconnect, RuntimeError):
                return
