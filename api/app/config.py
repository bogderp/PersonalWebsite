from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Compose passes unset variables as empty strings; treat those as unset.
    model_config = SettingsConfigDict(env_ignore_empty=True)

    site_env: Literal["local", "dev", "prod"] = "local"
    git_sha: str = "dev"
    data_dir: Path = Path("/data")

    contact_to: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    contact_daily_cap: int = 50
    contact_min_ms: int = 3000

    sky_enabled: bool = True
    sky_max_conn: int = 200
    sky_per_ip: int = 6
    public_host: str = ""

    @property
    def smtp_configured(self) -> bool:
        return all(
            (self.contact_to, self.smtp_host, self.smtp_user, self.smtp_password, self.smtp_from)
        )
