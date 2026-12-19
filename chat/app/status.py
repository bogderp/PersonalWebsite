from typing import Literal

from app.deps import Deps
from app.ledger import day_of
from app.store import StoreError

State = Literal["available", "site_limit", "visitor_limit", "unavailable"]


def _global_cap_reached(deps: Deps, now: float) -> bool:
    with deps.store.immediate() as con:
        row = con.execute(
            "SELECT n FROM counters WHERE key = 'req:global' AND window = ?", (day_of(now),)
        ).fetchone()
    return row is not None and row[0] >= deps.settings.chat_reqs_global_day


def compute_state(deps: Deps, now: float, visitor: str | None = None) -> State:
    if deps.model is None or deps.knowledge is None or not deps.ledger.readable():
        return "unavailable"
    try:
        capped = _global_cap_reached(deps, now)
    except StoreError:
        return "unavailable"
    # caps_reached covers the spend block; the ledger stores no other block kind.
    if capped or deps.ledger.caps_reached(now):
        return "site_limit"
    try:
        if visitor is not None and deps.limits.visitor_exhausted(visitor, now):
            return "visitor_limit"
    except StoreError:
        return "unavailable"
    return "available"
