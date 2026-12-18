import sqlite3
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from app.config import ChatSettings
from app.store import Store, StoreError
from app.usage import Usage

MILLION = 1_000_000


@dataclass(frozen=True)
class Denied:
    outcome: str
    limit_name: str
    retry_after: int | None = None


@dataclass(frozen=True)
class Prices:
    input: int
    cache_write: int
    cache_write_1h: int
    cache_read: int
    output: int


PRICES: dict[str, Prices] = {
    "claude-haiku-5-5": Prices(100_000, 125_000, 200_000, 10_000, 500_000),
    "claude-sonnet-5-5": Prices(2_000_000, 2_500_000, 4_000_000, 100_000, 10_000_000),
    "claude-opus-5-5": Prices(4_000_000, 5_000_000, 8_000_000, 200_000, 20_000_000),
}

# Unknown models bill at the highest known price per field so a typo never under-reserves.
_MAX = Prices(*(max(getattr(p, f) for p in PRICES.values()) for f in Prices.__dataclass_fields__))


def _ceil_div(a: int, b: int) -> int:
    return -(-a // b)


def cost_micro(model: str, usage: Usage) -> int:
    p = PRICES.get(model, _MAX)
    total = (
        usage.input * p.input
        + usage.cache_write * p.cache_write
        + usage.cache_read * p.cache_read
        + usage.output * p.output
    )
    return _ceil_div(total, MILLION)


def worst_case_micro(model: str, prompt_tokens: int, max_tokens: int) -> int:
    p = PRICES.get(model, _MAX)
    return _ceil_div(prompt_tokens * p.cache_write + max_tokens * p.output, MILLION)


@dataclass(frozen=True)
class Reservation:
    id: str
    amount_micro: int


def day_of(now: float) -> str:
    return datetime.fromtimestamp(now, UTC).strftime("%Y-%m-%d")


def month_of(now: float) -> str:
    return datetime.fromtimestamp(now, UTC).strftime("%Y-%m")


def _spent(con: sqlite3.Connection, col: str, value: str) -> int:
    # An unsettled row counts at its reserved value, however old it is.
    row = con.execute(
        f"SELECT COALESCE(SUM(COALESCE(settled_micro, reserved_micro)), 0) FROM ledger "
        f"WHERE {col} = ?",
        (value,),
    ).fetchone()
    return int(row[0])


class Ledger:
    def __init__(self, store: Store, settings: ChatSettings) -> None:
        self.store = store
        self.day_cap = int(settings.chat_daily_spend_cap * MILLION)
        self.month_cap = int(settings.chat_monthly_spend_cap * MILLION)

    def reserve(self, kind: str, amount_micro: int, now: float) -> Reservation | Denied:
        day, month = day_of(now), month_of(now)
        try:
            with self.store.immediate() as con:
                if _spent(con, "day", day) + amount_micro > self.day_cap:
                    return Denied("site_budget_exhausted", "day_dollars")
                if _spent(con, "month", month) + amount_micro > self.month_cap:
                    return Denied("site_budget_exhausted", "month_dollars")
                rid = uuid.uuid4().hex
                con.execute(
                    "INSERT INTO ledger (id, kind, day, month, reserved_micro, created_at) "
                    "VALUES (?, ?, ?, ?, ?, ?)",
                    (rid, kind, day, month, amount_micro, int(now)),
                )
        except StoreError:
            return Denied("agent_unavailable", "ledger_unreadable")
        return Reservation(rid, amount_micro)

    def settle(self, res: Reservation, actual_micro: int | None) -> None:
        if actual_micro is None:
            return
        try:
            with self.store.immediate() as con:
                con.execute(
                    "UPDATE ledger SET settled_micro = ? WHERE id = ?", (actual_micro, res.id)
                )
        except StoreError:
            # The row keeps its reserved value, which only over-counts.
            return

    def readable(self) -> bool:
        try:
            with self.store.immediate() as con:
                con.execute("SELECT 1 FROM ledger LIMIT 1").fetchone()
        except StoreError:
            return False
        return True

    def caps_reached(self, now: float) -> bool:
        try:
            with self.store.immediate() as con:
                if self._blocked(con, now):
                    return True
                return (
                    _spent(con, "day", day_of(now)) >= self.day_cap
                    or _spent(con, "month", month_of(now)) >= self.month_cap
                )
        except StoreError:
            return True

    def block_provider(self, until: float) -> None:
        try:
            with self.store.immediate() as con:
                con.execute(
                    "INSERT INTO kv (key, value) VALUES ('provider_block_until', ?) "
                    "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (str(until),),
                )
        except StoreError:
            return

    def provider_blocked(self, now: float) -> bool:
        try:
            with self.store.immediate() as con:
                return self._blocked(con, now)
        except StoreError:
            return True

    @staticmethod
    def _blocked(con: sqlite3.Connection, now: float) -> bool:
        row = con.execute("SELECT value FROM kv WHERE key = 'provider_block_until'").fetchone()
        return row is not None and now < float(row[0])
