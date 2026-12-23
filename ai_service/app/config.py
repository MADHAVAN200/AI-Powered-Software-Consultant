"""
app/config.py
Pydantic-settings based configuration.
Reads from .env file (or the parent folder's .env automatically).
"""
from __future__ import annotations

import os
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # ── Groq ─────────────────────────────────────────────────────────────────
    groq_api_key: str = ""
    groq_model:   str = "openai/gpt-oss-120b"

    # ── Server ────────────────────────────────────────────────────────────────
    host:    str = "0.0.0.0"
    port:    int = 8000
    debug:   bool = False

    # ── CORS ─────────────────────────────────────────────────────────────────
    backend_url:      str = "http://localhost:3001"
    allowed_origins:  str = "http://localhost:3001,http://localhost:8080"

    @property
    def origins_list(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    model_config = SettingsConfigDict(
        # Look for .env in ai_service/ first, then parent (project root)
        env_file=(
            str(Path(__file__).parent.parent / ".env"),          # ai_service/.env
            str(Path(__file__).parent.parent.parent / ".env"),   # project root .env
        ),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


settings = Settings()
