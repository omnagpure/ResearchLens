from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    frontend_origin: str = "http://localhost:5173"
    render: bool = False
    researchlens_access_code: SecretStr = SecretStr("")

    gemini_flash_model: str = "gemini-3.8-flash"
    gemini_fallback_models: str = "gemini-3.5-flash-lite,gemini-3.6-flash"
    gemini_embedding_texts_per_minute: int = Field(default=80, ge=1, le=100_000)
    gemini_api_key: SecretStr = SecretStr("")
    qdrant_url: str = ""
    qdrant_api_key: SecretStr = SecretStr("")

    @property
    def private_preview(self) -> bool:
        return self.render or bool(self.researchlens_access_code)


@lru_cache
def settings() -> Settings:
    return Settings()
