"""Application configuration loaded from environment variables."""

from functools import lru_cache
import json
from pathlib import Path
from typing import Annotated, List

from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[2]
DEV_FALLBACK_JWT_SECRET = "dev-only-insecure-copilot-secret-change-in-production"


class Settings(BaseSettings):
    """Typed application settings for the independent Hyundai Copilot backend."""

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "Hyundai Copilot API"
    app_env: str = "development"
    app_version: str = "1.0.0"
    host: str = "0.0.0.0"
    port: int = 8000

    cors_origins: Annotated[List[str], NoDecode] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    database_url: str = (
        "postgresql+psycopg://postgres:postgres@localhost:5432/hyundai_copilot_db"
    )

    jwt_secret_key: str = DEV_FALLBACK_JWT_SECRET
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 60

    file_storage_path: Path = Field(
        default=BASE_DIR / "data" / "uploads",
        validation_alias=AliasChoices("FILE_STORAGE_PATH", "UPLOAD_DIR"),
    )
    chroma_db_dir: Path = Field(
        default=BASE_DIR / "data" / "chroma_db",
        validation_alias=AliasChoices("CHROMA_DB_PATH", "CHROMA_DB_DIR"),
    )
    chroma_collection_name: str = "hyundai_copilot_knowledge"
    embedding_model_name: str = "sentence-transformers/all-MiniLM-L6-v2"
    embedding_dimension: int = 384
    chunk_size_tokens: int = 800
    chunk_overlap_tokens: int = 150
    rag_top_k: int = 5
    max_upload_size_mb: int = 20

    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.5-flash"
    gemini_temperature: float = 0.1
    gemini_timeout_seconds: int = 45

    @property
    def max_upload_size_bytes(self) -> int:
        """Maximum allowed PDF upload size in bytes."""
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def normalized_database_url(self) -> str:
        """Normalize postgres:// or postgresql:// URLs to use psycopg v3 driver."""
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg://" + url[len("postgres://") :]
        if url.startswith("postgresql://"):
            return "postgresql+psycopg://" + url[len("postgresql://") :]
        return url

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> List[str]:
        """Support comma-separated or JSON-array CORS origins without trailing slashes."""
        if isinstance(value, str):
            stripped = value.strip()
            if stripped.startswith("["):
                parsed = json.loads(stripped)
                if isinstance(parsed, list):
                    return [
                        str(origin).strip().rstrip("/")
                        for origin in parsed
                        if str(origin).strip()
                    ]
            return [
                origin.strip().rstrip("/")
                for origin in stripped.split(",")
                if origin.strip()
            ]
        if isinstance(value, list):
            return [
                str(origin).strip().rstrip("/")
                for origin in value
                if str(origin).strip()
            ]
        raise ValueError("CORS_ORIGINS must be a comma-separated string or list.")

    @field_validator("jwt_secret_key")
    @classmethod
    def validate_jwt_secret(cls, value: str, info) -> str:
        """Require a strong non-default JWT secret in production."""
        app_env = str(info.data.get("app_env", "development")).lower()
        if app_env == "production" and (
            not value or value == DEV_FALLBACK_JWT_SECRET or len(value) < 32
        ):
            raise ValueError(
                "JWT_SECRET_KEY must be set to a strong secret (>= 32 chars) in production."
            )
        return value

    @field_validator("database_url")
    @classmethod
    def validate_production_database_url(cls, value: str, info) -> str:
        """Reject local default postgres:postgres URL in production."""
        app_env = str(info.data.get("app_env", "development")).lower()
        if (
            app_env == "production"
            and "postgres:postgres@localhost" in value.strip().lower()
        ):
            raise ValueError(
                "DATABASE_URL must point to a managed PostgreSQL instance in production."
            )
        return value


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
