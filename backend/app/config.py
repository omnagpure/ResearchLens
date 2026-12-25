from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    frontend_origin: str = "http://localhost:5173"
    render: bool = False

    gemini_answer_model: str = "gemini-3.5-flash-lite"
    gemini_flash_model: str = "gemini-3.8-flash"
    gemini_fallback_models: str = "gemini-3.5-flash-lite,gemini-3.6-flash"
    gemini_api_key: SecretStr = SecretStr("")
    qdrant_url: str = ""
    qdrant_api_key: SecretStr = SecretStr("")


@lru_cache
def settings() -> Settings:
    return Settings()
