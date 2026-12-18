from datetime import UTC, datetime

import pytest

from app.config import ChatSettings
from app.ledger import Denied, Ledger, Reservation, cost_micro, worst_case_micro
from app.store import Store, StoreError
from app.usage import Usage

HAIKU = "claude-haiku-5-5"


def ts(s: str) -> float:
    return datetime.fromisoformat(s).replace(tzinfo=UTC).timestamp()


@pytest.fixture
def store(tmp_path):
    s = Store(tmp_path / "chat.sqlite3")
    s.init()
    return s


@pytest.fixture
def ledger(store):
    return Ledger(store, ChatSettings())


NOON = ts("2026-12-17T12:00:00")


def test_cost_micro_haiku():
    assert cost_micro(HAIKU, Usage(input=500, cache_write=0, cache_read=10000, output=400)) == 350


def test_worst_case_micro_haiku():
    assert worst_case_micro(HAIKU, 10_000, 600) == 1550


def test_unknown_model_bills_at_highest_known_price():
    u = Usage(input=1_000_000, cache_write=1_000_000, cache_read=1_000_000, output=1_000_000)
    assert cost_micro("mystery", u) == 4_000_000 + 5_000_000 + 200_000 + 20_000_000


def test_reserve_refuses_when_day_cap_would_be_exceeded(ledger):
    assert isinstance(ledger.reserve("chat", 900_000, NOON), Reservation)
    assert ledger.reserve("chat", 100_001, NOON) == Denied("site_budget_exhausted", "day_dollars")


def test_reserve_refuses_when_month_cap_would_be_exceeded(ledger):
    for d in range(1, 15):
        day = ts(f"2026-12-{d:02d}T12:00:00")
        assert isinstance(ledger.reserve("chat", 1_000_000, day), Reservation)
    assert isinstance(ledger.reserve("chat", 900_000, ts("2026-12-15T12:00:00")), Reservation)
    denied = ledger.reserve("chat", 100_001, ts("2026-12-16T12:00:00"))
    assert denied == Denied("site_budget_exhausted", "month_dollars")


def test_settle_replaces_reservation_with_usage_cost(ledger):
    res = ledger.reserve("chat", 900_000, NOON)
    ledger.settle(res, 350)
    assert isinstance(ledger.reserve("chat", 999_000, NOON), Reservation)


def test_settle_none_keeps_the_reservation(ledger):
    res = ledger.reserve("chat", 900_000, NOON)
    ledger.settle(res, None)
    assert isinstance(ledger.reserve("chat", 100_001, NOON), Denied)


def test_reservation_older_than_5_minutes_counts_at_reserved_value(ledger):
    ledger.reserve("chat", 900_000, NOON)
    assert isinstance(ledger.reserve("chat", 100_001, NOON + 600), Denied)


def test_reservation_before_midnight_settles_against_its_own_day(ledger):
    late = ts("2026-12-17T23:59:00")
    res = ledger.reserve("chat", 900_000, late)
    ledger.settle(res, 100)
    next_day = ts("2026-12-18T00:01:00")
    assert isinstance(ledger.reserve("chat", 1_000_000, next_day), Reservation)
    assert isinstance(ledger.reserve("chat", 1_000_000, late), Denied)


def test_day_and_month_caps_reset_at_utc_boundaries(ledger):
    ledger.reserve("chat", 1_000_000, ts("2026-12-31T23:59:59"))
    assert ledger.caps_reached(ts("2026-12-31T23:59:59"))
    assert not ledger.caps_reached(ts("2027-01-01T00:00:00"))
    assert isinstance(ledger.reserve("chat", 1_000_000, ts("2027-01-01T00:00:00")), Reservation)


def test_provider_block_flips_caps_reached_until_expiry(ledger):
    assert not ledger.caps_reached(NOON)
    ledger.block_provider(NOON + 60)
    assert ledger.provider_blocked(NOON) and ledger.caps_reached(NOON)
    assert not ledger.provider_blocked(NOON + 61)
    assert not ledger.caps_reached(NOON + 61)


def test_unreadable_ledger_fails_closed(ledger, monkeypatch):
    def boom(*a, **k):
        raise StoreError("locked")

    monkeypatch.setattr(ledger.store, "immediate", boom)
    assert ledger.reserve("chat", 1, NOON) == Denied("agent_unavailable", "ledger_unreadable")
    assert ledger.caps_reached(NOON)
