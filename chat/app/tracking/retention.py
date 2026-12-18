import asyncio
import logging
import time
from typing import TYPE_CHECKING

from app.recorder import Recorder
from app.store import Store

if TYPE_CHECKING:
    from app.deps import Deps

log = logging.getLogger("chat.retention")
DAY = 86400
INTERVAL_S = 3600


def purge_older_than(store: Store, days: int, now: float) -> int:
    cutoff = int(now - days * DAY)
    n = 0
    with store.immediate() as con:
        for sql in (
            "DELETE FROM messages WHERE conversation_id IN"
            " (SELECT id FROM conversations WHERE last_at < ?)",
            "DELETE FROM turns WHERE ts < ?",
            "DELETE FROM conversations WHERE last_at < ?",
        ):
            n += con.execute(sql, (cutoff,)).rowcount
    return n


def purge(store: Store, recorder: Recorder, days: int, now: float) -> int:
    """Deletes Langfuse traces first, best effort, while the conversation ids still exist."""
    cutoff = int(now - days * DAY)
    con = store.connect()
    try:
        rows = con.execute("SELECT id FROM conversations WHERE last_at < ?", (cutoff,))
        ids = [r[0] for r in rows]
    finally:
        con.close()
    delete = getattr(recorder, "delete_conversations", None)
    if ids and delete:
        try:
            delete(ids)
        except Exception:
            log.warning("trace deletion failed", exc_info=True)
    return purge_older_than(store, days, now)


async def run(deps: Deps) -> None:
    while True:
        try:
            await asyncio.to_thread(
                purge, deps.store, deps.recorder, deps.settings.chat_retention_days, time.time()
            )
        except Exception:
            log.warning("retention purge failed", exc_info=True)
        await asyncio.sleep(INTERVAL_S)
