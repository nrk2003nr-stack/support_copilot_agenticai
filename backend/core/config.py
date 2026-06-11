"""
Fixed core/config.py
====================
Save this as: backend/core/config.py

KEY ADDITIONS:
- GEMINI_API_KEY for free Google Gemini API
- AI_PROVIDER to switch between openai/gemini
- USE_MEM0 flag for real Mem0 integration
- GEMINI_MODEL and GEMINI_EMBED_MODEL
"""
from pydantic_settings import BaseSettings
from pydantic import field_validator
from typing import Optional


class Settings(BaseSettings):
    # ── App ────────────────────────────────────────────────────────────────────
    APP_NAME: str = "Support Copilot"
    DEBUG: bool = False
    SECRET_KEY: str = "change-me-in-production-use-a-long-random-string"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # ── Database ───────────────────────────────────────────────────────────────
    DATABASE_URL: str = "sqlite:///./support_copilot.db"

    # ── AI Provider ────────────────────────────────────────────────────────────
    # Set AI_PROVIDER=gemini to use free Google Gemini
    # Set AI_PROVIDER=openai to use OpenAI (requires paid key)
    AI_PROVIDER: str = "gemini"

    # ── Google Gemini (FREE) ───────────────────────────────────────────────────
    # Get your free key at: https://aistudio.google.com/app/apikey
    # Free tier: 15 requests/min, 1 million tokens/day
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-1.5-flash"           # fast, free
    GEMINI_PRO_MODEL: str = "gemini-1.5-pro"         # smarter, still free (lower limits)
    GEMINI_EMBED_MODEL: str = "models/embedding-001"  # for ChromaDB embeddings

    # ── OpenAI (optional, paid) ────────────────────────────────────────────────
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    OPENAI_VISION_MODEL: str = "gpt-4o-mini"
    OPENAI_STT_MODEL: str = "whisper-1"

    # ── ChromaDB ───────────────────────────────────────────────────────────────
    CHROMA_PERSIST_DIR: str = "./chroma_db"
    CHROMA_PATH: str = "./chroma_db"

    # ── Mem0 Memory ────────────────────────────────────────────────────────────
    # Set USE_MEM0=true and add MEM0_API_KEY to use real Mem0
    # Get key at: https://app.mem0.ai
    # Without MEM0: uses JSON file (still works, just local)
    USE_MEM0: bool = False
    MEM0_API_KEY: Optional[str] = None

    # ── Channels ───────────────────────────────────────────────────────────────
    SENDGRID_API_KEY: Optional[str] = None
    FROM_EMAIL: str = "support@yourdomain.com"
    TWILIO_ACCOUNT_SID: Optional[str] = None
    TWILIO_AUTH_TOKEN: Optional[str] = None
    TWILIO_WHATSAPP_NUMBER: Optional[str] = None
    SLACK_BOT_TOKEN: Optional[str] = None
    SLACK_SIGNING_SECRET: Optional[str] = None
    SLACK_ENABLED: bool = False
    SLACK_WEBHOOK_SECRET: Optional[str] = None
    WHATSAPP_ENABLED: bool = False
    WHATSAPP_WEBHOOK_SECRET: Optional[str] = None
    EMAIL_ENABLED: bool = False
    EMAIL_WEBHOOK_SECRET: Optional[str] = None

    # ── Redis / Celery (optional) ──────────────────────────────────────────────
    REDIS_URL: str = "redis://localhost:6379/0"

    # ── Frontend ───────────────────────────────────────────────────────────────
    FRONTEND_URL: str = "http://localhost:3000"

    @field_validator("DEBUG", mode="before")
    @classmethod
    def parse_debug(cls, value):
        if isinstance(value, str):
            normalized = value.strip().lower()
            if normalized in {"release", "prod", "production", "false", "0", "no", "off"}:
                return False
            if normalized in {"debug", "dev", "development", "true", "1", "yes", "on"}:
                return True
        return value

    @property
    def has_ai(self) -> bool:
        """True if any AI API is configured."""
        return bool(self.GEMINI_API_KEY or self.OPENAI_API_KEY)

    @property
    def active_ai_provider(self) -> str:
        """Returns which AI provider is actually available."""
        if self.AI_PROVIDER == "gemini" and self.GEMINI_API_KEY:
            return "gemini"
        if self.OPENAI_API_KEY:
            return "openai"
        return "none"

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()