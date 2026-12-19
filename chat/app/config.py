from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class ChatSettings(BaseSettings):
    # Compose passes unset variables as empty strings; treat those as unset.
    model_config = SettingsConfigDict(env_ignore_empty=True)

    site_env: Literal["local", "dev", "prod"] = "local"
    git_sha: str = "dev"
    data_dir: Path = Path("/data")
    public_host: str = ""

    contact_to: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""

    anthropic_api_key: str = ""
    chat_model: str = "claude-haiku-5-5"
    chat_daily_spend_cap: Decimal = Decimal("1.00")
    chat_monthly_spend_cap: Decimal = Decimal("15.00")
    chat_knowledge_dir: Path = Path("/app/content/knowledge")
    # Where ask.yaml and the copy load from; unset means the parent of chat_knowledge_dir.
    chat_content_dir: Path | None = None
    chat_knowledge_reload_s: float = 5.0
    chat_eval_file: str = ""
    chat_secret: str = ""
    chat_pow_bits: int = 18
    chat_msg_max_chars: int = 600
    chat_turns_per_conv: int = 8
    chat_conv_idle_s: int = 1800
    chat_conv_life_s: int = 7200
    chat_convs_per_visitor_day: int = 3
    chat_msgs_per_visitor_day: int = 30
    chat_reqs_per_visitor_hour: int = 20
    chat_streams_per_visitor: int = 1
    chat_streams_global: int = 4
    chat_reqs_global_day: int = 300
    chat_chat_max_tokens: int = 1500
    chat_page_max_tokens: int = 4000
    chat_pages_per_conv: int = 1
    chat_pages_per_visitor_day: int = 2
    chat_pages_global_day: int = 10
    chat_first_message_min_ms: int = 1500
    chat_retention_days: int = 90
    chat_sdk_max_retries: int = 0
    chat_effort: str = "low"

    langfuse_public_key: str = ""
    langfuse_secret_key: str = ""
    langfuse_base_url: str = "https://us.cloud.langfuse.com"

    @property
    def content_dir(self) -> Path:
        return self.chat_content_dir or self.chat_knowledge_dir.parent

    @property
    def smtp_configured(self) -> bool:
        return all(
            (self.contact_to, self.smtp_host, self.smtp_user, self.smtp_password, self.smtp_from)
        )


@lru_cache
def get_settings() -> ChatSettings:
    return ChatSettings()
