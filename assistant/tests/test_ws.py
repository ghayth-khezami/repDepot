"""End-to-end over the real WebSocket endpoint, with a scripted transcriber and a mocked NestJS API."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from repdepot_assistant.app import create_app
from repdepot_assistant.audio.stt import Transcript
from repdepot_assistant.backoffice.client import Backoffice
from repdepot_assistant.config import Settings

ORIGIN = {"origin": "http://localhost:5173"}
ADMIN = "admin-token-123456"
SELLER = "seller-token-123456"


class ScriptedTranscriber:
    """Returns the next scripted sentence for each utterance."""

    def __init__(self) -> None:
        self.script: list[str] = []

    @property
    def ready(self) -> bool:
        return True

    async def transcribe(self, pcm: bytes, *, wake: bool = False) -> Transcript:
        return Transcript(self.script.pop(0) if self.script else "", len(pcm) / 32000, 0.01)


class FakeApi:
    def __init__(self) -> None:
        self.created: list[dict[str, Any]] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        token = request.headers.get("authorization", "").removeprefix("Bearer ")
        if token not in (ADMIN, SELLER):
            return httpx.Response(401, json={"message": "Unauthorized"})
        if request.url.path == "/auth/me":
            role = "ADMIN" if token == ADMIN else "SELLER"
            return httpx.Response(200, json={"user": {"id": "u1", "email": "a@b.tn", "role": role}})
        if request.method == "POST" and request.url.path == "/clients":
            body = json.loads(request.content)
            self.created.append(body)
            return httpx.Response(201, json={"id": "c1", **body})
        return httpx.Response(200, json={"data": [], "meta": {"total": 0}})


@pytest.fixture
def env() -> Iterator[tuple[TestClient, ScriptedTranscriber, FakeApi]]:
    fake_api = FakeApi()
    stt = ScriptedTranscriber()
    settings = Settings(allowed_origins=["http://localhost:5173"], auth_timeout_seconds=1, _env_file=None)  # type: ignore[call-arg]
    app = create_app(
        settings,
        transcriber=stt,
        api=Backoffice("http://api.test", transport=httpx.MockTransport(fake_api)),
    )
    with TestClient(app) as client:
        yield client, stt, fake_api


def receive_until(ws: Any, kind: str) -> dict[str, Any]:
    for _ in range(10):
        msg: dict[str, Any] = ws.receive_json()
        if msg["type"] == kind:
            return msg
    raise AssertionError(f"no {kind} message")


def test_health(env: tuple[TestClient, ScriptedTranscriber, FakeApi]) -> None:
    client, _, _ = env
    assert client.get("/health").json()["status"] == "ok"


def test_rejects_foreign_origin(env: tuple[TestClient, ScriptedTranscriber, FakeApi]) -> None:
    client, _, _ = env
    with (
        pytest.raises(WebSocketDisconnect),
        client.websocket_connect("/ws", headers={"origin": "https://evil.example"}) as ws,
    ):
        ws.receive_json()


@pytest.mark.parametrize("token", ["not-a-valid-token-xx", SELLER])
def test_only_admins_get_in(env: tuple[TestClient, ScriptedTranscriber, FakeApi], token: str) -> None:
    client, _, _ = env
    with client.websocket_connect("/ws", headers=ORIGIN) as ws:
        ws.send_json({"type": "auth", "token": token})
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
        assert closed.value.code == 4003


def test_wake_word_then_voice_flow(env: tuple[TestClient, ScriptedTranscriber, FakeApi]) -> None:
    client, stt, api = env
    with client.websocket_connect("/ws", headers=ORIGIN) as ws:
        ws.send_json({"type": "auth", "token": ADMIN})
        assert receive_until(ws, "ready")["speech"] is True

        def speak(text: str, mode: str = "command") -> None:
            stt.script.append(text)
            ws.send_json({"type": "utterance.start", "mode": mode})
            ws.send_bytes(b"\x01\x00" * 3200)
            ws.send_json({"type": "utterance.end"})

        speak("chnowa el jaw", mode="wake")  # not the wake word
        assert ws.receive_json()["type"] == "wake.miss"

        speak("ريب ديبو زيد كليان جديد احمد بن علي", mode="wake")
        assert ws.receive_json()["type"] == "wake"
        assert receive_until(ws, "transcript")["text"] == "زيد كليان جديد احمد بن علي"
        reply = receive_until(ws, "reply")
        assert reply["lang"] == "ar" and reply["expect"] == "phone" and reply["card"]["intent"] == "create_client"

        speak("98 818 124")
        assert receive_until(ws, "reply")["expect"] == "address"
        ws.send_json({"type": "text", "text": "Sousse"})
        assert receive_until(ws, "reply")["expect"] == "email"
        ws.send_json({"type": "text", "text": "ahmed at gmail dot com"})
        reply = receive_until(ws, "reply")
        assert reply["state"] == "confirming" and not api.created

        ws.send_json({"type": "choice", "value": "confirm"})
        reply = receive_until(ws, "reply")
        assert reply["state"] == "done" and reply["refresh"] == ["Client"]
        assert reply["navigate"].startswith("/clients?search=98818124")
        assert api.created == [
            {
                "firstName": "احمد",
                "lastName": "بن علي",
                "phoneNumber": "98818124",
                "address": "Sousse",
                "email": "ahmed@gmail.com",
            }
        ]


def test_off_topic_and_bad_messages(env: tuple[TestClient, ScriptedTranscriber, FakeApi]) -> None:
    client, _, _ = env
    with client.websocket_connect("/ws", headers=ORIGIN) as ws:
        ws.send_json({"type": "auth", "token": ADMIN})
        receive_until(ws, "ready")
        ws.send_json({"type": "text", "text": "what's a good recipe for couscous"})
        assert "Bébé Dépôt" in receive_until(ws, "reply")["text"]
        ws.send_text("{not json")
        assert ws.receive_json()["code"] == "bad_message"
        ws.send_json({"type": "ping"})
        assert ws.receive_json()["type"] == "pong"
