# Конфигурационные настройки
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
    max_rental_days: int = 14
    confirm_ttl_hours: int = 24


settings = Settings()
