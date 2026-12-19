import sqlite3
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from app.config import ChatSettings
from app.ledger import Denied, day_of
from app.store import Store, StoreError

_UNREADABLE = Denied("agent_unavailable", "limiter_unreadable")


@dataclass(frozen=True)
class Conversation:
    id: str
    visitor: str
    user_turns: int


def _hour_of(now: float) -> str:
    return datetime.fromtimestamp(now, UTC).strftime("%Y-%m-%dT%H")


def _n(con: sqlite3.Connection, key: str, window: str) -> int:
    row = con.execute("SELECT n FROM counters WHERE key = ? AND window = ?", (key, window))
    found = row.fetchone()
    return found[0] if found else 0


def _bump(con: sqlite3.Connection, key: str, window: str) -> None:
    con.execute(
        "INSERT INTO counters (key, window, n) VALUES (?, ?, 1) "
        "ON CONFLICT(key, window) DO UPDATE SET n = n + 1",
        (key, window),
    )


class Limits:
    def __init__(self, store: Store, settings: ChatSettings) -> None:
        self.store = store
        self.s = settings

    def visitor_exhausted(self, visitor: str, now: float) -> bool:
        """Read-only: this visitor is out of conversations or messages for the day."""
        day = day_of(now)
        with self.store.immediate() as con:
            return (
                _n(con, f"conv:{visitor}", day) >= self.s.chat_convs_per_visitor_day
                or _n(con, f"msg:{visitor}", day) >= self.s.chat_msgs_per_visitor_day
            )

    def start_conversation(self, visitor: str, now: float, terms_version: int = 0) -> str | Denied:
        day, key = day_of(now), f"conv:{visitor}"
        try:
            with self.store.immediate() as con:
                if _n(con, key, day) >= self.s.chat_convs_per_visitor_day:
                    return Denied("visitor_daily_limit", "convs_per_visitor_day")
                _bump(con, key, day)
                cid = uuid.uuid4().hex
                con.execute(
                    "INSERT INTO conversations "
                    "(id, visitor, created_at, last_at, user_turns, terms_version) "
                    "VALUES (?, ?, ?, ?, 0, ?)",
                    (cid, visitor, int(now), int(now), terms_version),
                )
                return cid
        except StoreError:
            return _UNREADABLE

    def admit_message(
        self, conversation_id: str, visitor: str, now: float
    ) -> Conversation | Denied:
        s, day, hour = self.s, day_of(now), _hour_of(now)
        try:
            with self.store.immediate() as con:
                row = con.execute(
                    "SELECT created_at, last_at, user_turns FROM conversations "
                    "WHERE id = ? AND visitor = ?",
                    (conversation_id, visitor),
                ).fetchone()
                if row is None:
                    return Denied("conversation_limit", "conversation_unknown")
                created, last, turns = row
                if now - last > s.chat_conv_idle_s:
                    return Denied("conversation_limit", "conv_idle_s")
                if now - created > s.chat_conv_life_s:
                    return Denied("conversation_limit", "conv_life_s")
                if turns >= s.chat_turns_per_conv:
                    return Denied("conversation_limit", "turns_per_conv")
                if _n(con, f"msg:{visitor}", day) >= s.chat_msgs_per_visitor_day:
                    return Denied("visitor_daily_limit", "msgs_per_visitor_day")
                if _n(con, f"hour:{visitor}", hour) >= s.chat_reqs_per_visitor_hour:
                    wait = 3600 - int(now) % 3600
                    return Denied("rate_slow_down", "reqs_per_visitor_hour", retry_after=wait)
                if _n(con, "req:global", day) >= s.chat_reqs_global_day:
                    return Denied("site_budget_exhausted", "reqs_global_day")
                _bump(con, f"msg:{visitor}", day)
                _bump(con, f"hour:{visitor}", hour)
                _bump(con, "req:global", day)
                con.execute(
                    "UPDATE conversations SET user_turns = user_turns + 1, last_at = ? "
                    "WHERE id = ?",
                    (int(now), conversation_id),
                )
                return Conversation(conversation_id, visitor, turns + 1)
        except StoreError:
            return _UNREADABLE


class StreamGate:
    """In-memory: valid only for the single uvicorn worker the spec requires."""

    def __init__(self, settings: ChatSettings) -> None:
        self.per_visitor = settings.chat_streams_per_visitor
        self.total = settings.chat_streams_global
        self.active: dict[str, int] = {}

    def acquire(self, visitor: str) -> bool:
        if sum(self.active.values()) >= self.total:
            return False
        if self.active.get(visitor, 0) >= self.per_visitor:
            return False
        self.active[visitor] = self.active.get(visitor, 0) + 1
        return True

    def release(self, visitor: str) -> None:
        n = self.active.get(visitor, 0) - 1
        if n > 0:
            self.active[visitor] = n
        else:
            self.active.pop(visitor, None)
