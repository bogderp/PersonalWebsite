import logging
from collections.abc import Sequence

from app.config import ChatSettings
from app.recorder import Recorder, TurnRecord
from app.store import Store
from app.tracking.langfuse_rec import LangfuseRecorder
from app.tracking.mask import mask_pii
from app.tracking.retention import purge_older_than
from app.tracking.turnlog import SqliteTurnLog

log = logging.getLogger("chat.tracking")

__all__ = [
    "CompositeRecorder",
    "LangfuseRecorder",
    "SqliteTurnLog",
    "build_recorder",
    "mask_pii",
    "purge_older_than",
]


class CompositeRecorder:
    def __init__(self, recorders: Sequence[Recorder]) -> None:
        self.recorders = list(recorders)

    def record(self, rec: TurnRecord) -> None:
        for r in self.recorders:
            try:
                r.record(rec)
            except Exception:
                log.warning("recorder failed", exc_info=True)

    def delete_conversations(self, conversation_ids: list[str]) -> None:
        for r in self.recorders:
            fn = getattr(r, "delete_conversations", None)
            if fn:
                fn(conversation_ids)

    def flush(self) -> None:
        for r in self.recorders:
            fn = getattr(r, "flush", None)
            if fn:
                try:
                    fn()
                except Exception:
                    log.warning("recorder flush failed", exc_info=True)


def build_recorder(settings: ChatSettings, store: Store) -> CompositeRecorder:
    recorders: list[Recorder] = [SqliteTurnLog(store)]
    if settings.langfuse_public_key and settings.langfuse_secret_key:
        recorders.append(LangfuseRecorder(settings))
    return CompositeRecorder(recorders)
