# Конфигурационные настройки
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    upload_dir: str = "/code/uploads"
    max_images_per_equipment: int = 5
    max_upload_mb: int = 5
    database_url: str
    secret_key: str
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440
    session_cookie_secure: bool = False
    smtp_host: str = "mailpit"
    smtp_port: int = 1025
    smtp_security: Literal["none", "ssl", "starttls"] = "none"
    smtp_username: str = ""
    smtp_password: SecretStr = SecretStr("")
    mail_from: str = "AERO <no-reply@aero.test>"
    max_rental_days: int = 14
    confirm_ttl_hours: int = 24


settings = Settings()
