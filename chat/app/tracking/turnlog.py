import json
import logging
import sys

from app.recorder import TurnRecord
from app.store import Store

log = logging.getLogger("chat.turnlog")

COLUMNS = (
    "id, conversation_id, turn_index, ts, visitor, question, answer, model, input_tokens, "
    "cache_write_tokens, cache_read_tokens, output_tokens, cost_micro, latency_ms, outcome, "
    "limit_name, refusal, flags, could_not_answer, page_kind, component_types, title, "
    "page_json, validation_json, caption_rejections, clamps"
)


def _b(v: bool | None) -> int | None:
    return None if v is None else int(v)


class SqliteTurnLog:
    def __init__(self, store: Store) -> None:
        self.store = store

    def record(self, rec: TurnRecord) -> None:
        try:
            self._write(rec)
        except Exception:
            log.warning("turn log write failed", exc_info=True)
        # Ids, outcome, cost and latency only: no question or answer text on stdout.
        line = {
            "event": "turn",
            "id": rec.id,
            "conversation_id": rec.conversation_id,
            "turn_index": rec.turn_index,
            "outcome": rec.outcome,
            "limit_name": rec.limit_name,
            "cost_micro": rec.cost_micro,
            "latency_ms": rec.latency_ms,
        }
        sys.stdout.write(json.dumps(line) + "\n")
        sys.stdout.flush()

    def _write(self, rec: TurnRecord) -> None:
        vals = (
            rec.id,
            rec.conversation_id,
            rec.turn_index,
            rec.ts,
            rec.visitor,
            rec.question,
            rec.answer,
            rec.model,
            rec.input_tokens,
            rec.cache_write_tokens,
            rec.cache_read_tokens,
            rec.output_tokens,
            rec.cost_micro,
            rec.latency_ms,
            rec.outcome,
            rec.limit_name,
            _b(rec.refusal),
            ",".join(rec.flags),
            _b(rec.could_not_answer),
            rec.page_kind,
            rec.component_types,
            rec.title,
            rec.page_json,
            rec.validation_json,
            rec.caption_rejections,
            rec.clamps,
        )
        marks = ", ".join("?" * len(vals))
        with self.store.immediate() as con:
            con.execute(f"INSERT OR REPLACE INTO turns ({COLUMNS}) VALUES ({marks})", vals)
