from pathlib import Path

import yaml
from pydantic import BaseModel, ConfigDict, ValidationError

OUTCOME_CODES = (
    "conversation_limit",
    "visitor_daily_limit",
    "rate_slow_down",
    "site_budget_exhausted",
    "off_topic",
    "rejected_input",
    "agent_unavailable",
    "bot_suspected",
    "page_limit",
    "page_budget_exhausted",
    "page_invalid",
    "page_expired",
)


class CopyError(Exception):
    pass


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class StatusCopy(_Strict):
    available: str
    site_limit: str
    visitor_limit: str
    unavailable: str


class OutcomeCopy(_Strict):
    line: str
    note: str | None = None


class CannedCopy(_Strict):
    bot_reply: str
    off_topic_suggest: str


class TermsCopy(_Strict):
    version: int
    title: str
    lines: list[str]
    contact: str
    start: str
    stale: str


class ChatLines(_Strict):
    placeholder: str
    thinking: str
    send: str
    new_conversation: str
    retry: str
    ask_again: str
    contact_button: str
    sources: str
    working: str


class ContactCopy(_Strict):
    prefill_note: str
    include_conversation: str
    close: str


class PageCopy(_Strict):
    label: str


class ChatCopy(_Strict):
    status: StatusCopy
    outcomes: dict[str, OutcomeCopy]
    canned: CannedCopy
    terms: TermsCopy
    chat: ChatLines
    contact: ContactCopy
    page: PageCopy


def load_copy(content_dir: Path) -> ChatCopy:
    path = content_dir / "ask-agent.yaml"
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as e:
        raise CopyError(f"cannot read {path}: {e}") from e
    try:
        copy = ChatCopy.model_validate(raw)
    except ValidationError as e:
        where = "; ".join(
            ".".join(str(p) for p in err["loc"]) + f" ({err['msg']})" for err in e.errors()
        )
        raise CopyError(f"{path}: {where}") from e
    missing = [c for c in OUTCOME_CODES if c not in copy.outcomes]
    if missing:
        raise CopyError(f"{path}: outcomes missing {', '.join(missing)}")
    return copy
