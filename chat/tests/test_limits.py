from datetime import UTC, datetime

import pytest

from app.config import ChatSettings
from app.ledger import Denied
from app.limits import Conversation, Limits, StreamGate
from app.store import Store, StoreError


def ts(s: str) -> float:
    return datetime.fromisoformat(s).replace(tzinfo=UTC).timestamp()


NOON = ts("2026-12-17T12:00:00")


@pytest.fixture
def store(tmp_path):
    s = Store(tmp_path / "chat.sqlite3")
    s.init()
    return s


@pytest.fixture
def limits(store):
    return Limits(store, ChatSettings())


def test_ninth_user_turn_is_conversation_limit(limits):
    cid = limits.start_conversation("v", NOON)
    for i in range(8):
        conv = limits.admit_message(cid, "v", NOON + i)
        assert isinstance(conv, Conversation) and conv.user_turns == i + 1
    assert limits.admit_message(cid, "v", NOON + 9) == Denied(
        "conversation_limit", "turns_per_conv"
    )


def test_conversation_expires_after_30_idle_minutes_and_2_hours(limits):
    cid = limits.start_conversation("v", NOON)
    assert isinstance(limits.admit_message(cid, "v", NOON + 1700), Conversation)
    denied = limits.admit_message(cid, "v", NOON + 1700 + 1801)
    assert denied == Denied("conversation_limit", "conv_idle_s")
    cid = limits.start_conversation("w", NOON)
    t = NOON
    for _ in range(4):
        t += 1500
        assert isinstance(limits.admit_message(cid, "w", t), Conversation)
    assert limits.admit_message(cid, "w", NOON + 7201) == Denied(
        "conversation_limit", "conv_life_s"
    )


def test_unknown_or_foreign_conversation_is_conversation_limit(limits):
    assert isinstance(limits.admit_message("nope", "v", NOON), Denied)
    cid = limits.start_conversation("v", NOON)
    assert isinstance(limits.admit_message(cid, "other", NOON), Denied)


def test_fourth_conversation_per_visitor_day_is_visitor_daily_limit(limits):
    for _ in range(3):
        assert isinstance(limits.start_conversation("v", NOON), str)
    assert limits.start_conversation("v", NOON) == Denied(
        "visitor_daily_limit", "convs_per_visitor_day"
    )
    assert isinstance(limits.start_conversation("w", NOON), str)
    assert isinstance(limits.start_conversation("v", NOON + 86400), str)


def test_31st_message_per_visitor_day_is_visitor_daily_limit(store):
    limits = Limits(store, ChatSettings(chat_turns_per_conv=100, chat_reqs_per_visitor_hour=100))
    cid = limits.start_conversation("v", NOON)
    for i in range(30):
        assert isinstance(limits.admit_message(cid, "v", NOON + i), Conversation)
    assert limits.admit_message(cid, "v", NOON + 31) == Denied(
        "visitor_daily_limit", "msgs_per_visitor_day"
    )


def test_21st_request_in_an_hour_is_rate_slow_down_with_retry_after(store):
    s = ChatSettings(chat_turns_per_conv=100, chat_msgs_per_visitor_day=100)
    limits = Limits(store, s)
    cid = limits.start_conversation("v", NOON)
    for i in range(20):
        assert isinstance(limits.admit_message(cid, "v", NOON + i), Conversation)
    denied = limits.admit_message(cid, "v", NOON + 30)
    assert denied == Denied("rate_slow_down", "reqs_per_visitor_hour", retry_after=3570)


def test_301st_global_request_in_a_day_is_site_budget_exhausted(store):
    s = ChatSettings(chat_reqs_global_day=300, chat_convs_per_visitor_day=1000)
    limits = Limits(store, s)
    for n in range(300):
        v = f"v{n}"
        cid = limits.start_conversation(v, NOON)
        assert isinstance(limits.admit_message(cid, v, NOON), Conversation)
    cid = limits.start_conversation("last", NOON)
    assert limits.admit_message(cid, "last", NOON) == Denied(
        "site_budget_exhausted", "reqs_global_day"
    )


def test_denied_message_does_not_consume_a_turn(limits):
    cid = limits.start_conversation("v", NOON)
    limits.admit_message(cid, "other", NOON)
    conv = limits.admit_message(cid, "v", NOON)
    assert isinstance(conv, Conversation) and conv.user_turns == 1


def test_second_stream_for_one_visitor_is_refused_and_release_frees_it():
    gate = StreamGate(ChatSettings())
    assert gate.acquire("v")
    assert not gate.acquire("v")
    assert gate.acquire("w")
    gate.release("v")
    assert gate.acquire("v")


def test_fifth_global_stream_is_refused():
    gate = StreamGate(ChatSettings())
    for n in range(4):
        assert gate.acquire(f"v{n}")
    assert not gate.acquire("v4")
    gate.release("v0")
    assert gate.acquire("v4")


def test_sqlite_error_returns_agent_unavailable_not_an_exception(limits, monkeypatch):
    def boom(*a, **k):
        raise StoreError("disk")

    monkeypatch.setattr(limits.store, "immediate", boom)
    assert limits.start_conversation("v", NOON) == Denied("agent_unavailable", "limiter_unreadable")
    assert limits.admit_message("c", "v", NOON) == Denied("agent_unavailable", "limiter_unreadable")
