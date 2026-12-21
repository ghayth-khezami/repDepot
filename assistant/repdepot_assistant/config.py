"""Runtime settings, read once from the environment (prefix ``ASSISTANT_``) or ``.env``."""

from __future__ import annotations

from functools import lru_cache
from typing import Annotated

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ASSISTANT_", env_file=".env", extra="ignore")

    # --- Server ---
    host: str = "127.0.0.1"
    port: int = 8765
    log_level: str = "info"
    # Browser origins allowed to open the WebSocket. Empty = any (development only).
    allowed_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:5170", "http://localhost:5173"]
    )

    # --- Back office API (NestJS). Every action runs with the signed-in admin's own token. ---
    api_base_url: str = "http://localhost:3000"
    api_timeout_seconds: float = 10.0

    # --- Session limits ---
    auth_timeout_seconds: float = 5.0
    idle_timeout_seconds: float = 120.0  # the client pings every 25 s
    max_utterance_seconds: float = 20.0
    wake_max_seconds: float = 6.0
    max_utterances_per_minute: int = 30

    # --- Speech-to-text (faster-whisper / CTranslate2) ---
    stt_enabled: bool = True
    stt_model: str = "models/whisper-tn-ct2"
    stt_device: str = "cpu"
    stt_compute_type: str = "int8"
    stt_threads: int = 0
    stt_beam_size: int = 3
    stt_language: str = "ar"  # the Tunisian fine-tune was trained with the Arabic language token
    stt_max_concurrency: int = 1

    # --- Optional fallback brain: OpenAI-compatible chat endpoint (llama.cpp, vLLM…). Off when empty. ---
    llm_url: str = ""
    llm_model: str = "local"
    llm_api_key: str = ""
    llm_timeout_seconds: float = 8.0

    @field_validator("allowed_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [o.strip().rstrip("/") for o in value.split(",") if o.strip()]
        return value

    @field_validator("api_base_url")
    @classmethod
    def _strip_slash(cls, value: str) -> str:
        return value.rstrip("/")


@lru_cache
def get_settings() -> Settings:
    return Settings()
