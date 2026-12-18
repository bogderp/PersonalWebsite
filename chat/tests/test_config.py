from decimal import Decimal
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.config import ChatSettings, get_settings


def test_defaults_match_spec(chat_env):
    s = ChatSettings()
    assert (s.chat_model, s.chat_msg_max_chars, s.chat_turns_per_conv) == (
        "claude-haiku-5-5",
        600,
        8,
    )
    assert (s.chat_daily_spend_cap, s.chat_monthly_spend_cap) == (Decimal("1.00"), Decimal("15.00"))
    assert s.langfuse_base_url == "https://us.cloud.langfuse.com"
    assert (s.chat_pow_bits, s.chat_streams_global, s.chat_effort) == (18, 4, "low")
    assert s.chat_policy_file == "" and s.chat_secret == "" and s.anthropic_api_key == ""
    # Adaptive thinking spends from the same budget; 600 left long answers empty or cut.
    assert s.chat_chat_max_tokens >= 1500
    assert s.site_env == "local" and s.git_sha == "dev" and s.smtp_port == 587
    assert not s.smtp_configured


def test_data_dir_and_knowledge_dir_come_from_env(chat_env):
    s = ChatSettings()
    assert s.data_dir == chat_env
    assert s.chat_knowledge_dir == Path(chat_env / "knowledge")


def test_empty_env_counts_as_unset(monkeypatch, chat_env):
    monkeypatch.setenv("CHAT_MODEL", "")
    monkeypatch.setenv("LANGFUSE_BASE_URL", "")
    s = ChatSettings()
    assert s.chat_model == "claude-haiku-5-5"
    assert s.langfuse_base_url == "https://us.cloud.langfuse.com"


def test_site_env_is_restricted(monkeypatch, chat_env):
    monkeypatch.setenv("SITE_ENV", "staging")
    with pytest.raises(ValidationError):
        ChatSettings()


def test_smtp_configured_needs_every_field(monkeypatch, chat_env):
    for k, v in {
        "CONTACT_TO": "o@test.invalid",
        "SMTP_HOST": "h",
        "SMTP_USER": "u",
        "SMTP_PASSWORD": "p",
    }.items():
        monkeypatch.setenv(k, v)
    assert not ChatSettings().smtp_configured
    monkeypatch.setenv("SMTP_FROM", "f@test.invalid")
    assert ChatSettings().smtp_configured


def test_get_settings_reads_env(chat_env):
    assert get_settings().data_dir == chat_env
