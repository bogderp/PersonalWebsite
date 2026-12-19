import copy as pycopy
from pathlib import Path

import pytest
import yaml

from app.copy import ChatCopy, CopyError, load_copy

OUTCOMES = [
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
]

DATA = {
    "status": {"available": "a", "site_limit": "s", "visitor_limit": "v", "unavailable": "u"},
    "outcomes": {o: {"line": f"line {o}"} for o in OUTCOMES},
    "canned": {"bot_reply": "b", "off_topic_suggest": "o"},
    "terms": {
        "version": 1,
        "title": "Before you ask",
        "lines": ["One {turns_per_conv}", "Two {convs_per_visitor_day}"],
        "contact": "Get in touch",
        "start": "Start",
        "stale": "Reload.",
    },
    "chat": {
        k: k
        for k in (
            "placeholder thinking send new_conversation retry ask_again contact_button sources"
            " working"
        ).split()
    },
    "contact": {"prefill_note": "p", "include_conversation": "i", "close": "c"},
    "page": {"label": "l"},
}
DATA["outcomes"]["off_topic"]["note"] = "note"


def write(tmp_path: Path, data: dict) -> Path:
    (tmp_path / "ask-agent.yaml").write_text(yaml.safe_dump(data))
    return tmp_path


def test_load_copy_reads_every_key(tmp_path):
    c = load_copy(write(tmp_path, DATA))
    assert isinstance(c, ChatCopy)
    assert c.status.site_limit == "s"
    assert c.status.visitor_limit == "v"
    assert set(c.outcomes) == set(OUTCOMES)
    assert c.outcomes["off_topic"].note == "note"
    assert c.outcomes["conversation_limit"].note is None
    assert c.canned.bot_reply == "b"
    assert (c.terms.version, c.terms.contact, c.terms.stale) == (1, "Get in touch", "Reload.")
    assert len(c.terms.lines) == 2
    assert c.chat.sources == "sources"
    assert c.contact.prefill_note == "p"
    assert c.page.label == "l"


def test_load_copy_names_the_missing_key(tmp_path):
    data = pycopy.deepcopy(DATA)
    del data["outcomes"]["site_budget_exhausted"]["line"]
    with pytest.raises(CopyError) as exc:
        load_copy(write(tmp_path, data))
    assert "outcomes.site_budget_exhausted.line" in str(exc.value)


def test_load_copy_rejects_a_missing_outcome(tmp_path):
    data = pycopy.deepcopy(DATA)
    del data["outcomes"]["page_expired"]
    with pytest.raises(CopyError) as exc:
        load_copy(write(tmp_path, data))
    assert "page_expired" in str(exc.value)


def test_load_copy_rejects_unknown_keys(tmp_path):
    data = pycopy.deepcopy(DATA)
    data["chat"]["privacy_line"] = "x"
    with pytest.raises(CopyError) as exc:
        load_copy(write(tmp_path, data))
    assert "chat.privacy_line" in str(exc.value)


def test_load_copy_missing_file(tmp_path):
    with pytest.raises(CopyError):
        load_copy(tmp_path)


def test_load_copy_bad_yaml(tmp_path):
    (tmp_path / "ask-agent.yaml").write_text("a: [")
    with pytest.raises(CopyError):
        load_copy(tmp_path)
