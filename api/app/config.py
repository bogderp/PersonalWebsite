from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    site_env: Literal["local", "dev", "prod"] = "local"
    git_sha: str = "dev"
    data_dir: Path = Path("/data")
