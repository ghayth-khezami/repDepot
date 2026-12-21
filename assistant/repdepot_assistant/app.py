"""FastAPI application: ``GET /health`` and the ``/ws`` WebSocket. Heavy resources (speech model, HTTP pool,
optional LLM client) are created once in the lifespan and shared by every session."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, WebSocket

from . import protocol as proto
from .audio.stt import DisabledTranscriber, Transcriber, WhisperTranscriber
from .backoffice.client import Backoffice
from .config import Settings, get_settings
from .nlu.llm import LlmFallback
from .session import Session

log = logging.getLogger(__name__)


async def _load_transcriber(settings: Settings) -> Transcriber:
    if not settings.stt_enabled:
        log.info("speech disabled: typed commands only")
        return DisabledTranscriber()
    whisper = WhisperTranscriber(settings)
    try:
        await asyncio.to_thread(whisper.load)
    except Exception:  # missing model files, unsupported CPU…: keep the typed assistant alive
        log.exception("could not load the speech model %s: typed commands only", settings.stt_model)
        return DisabledTranscriber()
    return whisper


def create_app(
    settings: Settings | None = None,
    *,
    transcriber: Transcriber | None = None,
    api: Backoffice | None = None,
) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.api = api or Backoffice(settings.api_base_url, settings.api_timeout_seconds)
        app.state.transcriber = transcriber or await _load_transcriber(settings)
        app.state.fallback = LlmFallback(settings) if settings.llm_url else None
        app.state.sessions = 0
        try:
            yield
        finally:
            await app.state.api.aclose()
            if app.state.fallback is not None:
                await app.state.fallback.aclose()

    app = FastAPI(title="repDepot assistant", version="0.1.0", lifespan=lifespan, docs_url=None, redoc_url=None)

    @app.get("/health")
    async def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "speech": app.state.transcriber.ready,
            "llm": app.state.fallback is not None,
            "sessions": app.state.sessions,
        }

    @app.websocket("/ws")
    async def ws(websocket: WebSocket) -> None:
        origin = (websocket.headers.get("origin") or "").rstrip("/")
        if settings.allowed_origins and origin not in settings.allowed_origins:
            log.warning("refused WebSocket from origin %r", origin)
            await websocket.close(code=proto.CLOSE_POLICY)
            return
        app.state.sessions += 1
        try:
            await Session(
                websocket,
                settings=settings,
                api=app.state.api,
                transcriber=app.state.transcriber,
                fallback=app.state.fallback,
            ).run()
        finally:
            app.state.sessions -= 1

    return app
