import secrets
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="FLUOROTWIN_", env_file=".env", extra="ignore")

    database_url: str = f"sqlite:///{(BACKEND_DIR / 'fluorotwin.db').as_posix()}"
    # Random per process if unset: tokens are invalidated on restart, which is safe for dev.
    secret_key: str = secrets.token_urlsafe(48)
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 60 * 8
    upload_dir: Path = BACKEND_DIR / "uploads"
    push_enabled: bool = True
    # Until email delivery is set up, reset codes are printed to the backend console.
    dev_print_reset_codes: bool = True
    reset_code_minutes: int = 15

    groq_api_key: str = Field(default="", validation_alias="GROQ_API_KEY")
    groq_model: str = "llama-3.3-70b-versatile"
    groq_timeout_seconds: float = 30


settings = Settings()
