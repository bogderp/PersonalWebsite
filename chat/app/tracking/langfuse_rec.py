import logging
from typing import Any

from langfuse import Langfuse, propagate_attributes

from app.config import ChatSettings
from app.recorder import TurnRecord
from app.tracking.mask import mask_pii

log = logging.getLogger("chat.langfuse")

ENVIRONMENT = {"prod": "production", "dev": "staging", "local": "development"}


class LangfuseRecorder:
    def __init__(self, settings: ChatSettings, client: Any = None) -> None:
        self.client = client or Langfuse(
            public_key=settings.langfuse_public_key,
            secret_key=settings.langfuse_secret_key,
            base_url=settings.langfuse_base_url,
            environment=ENVIRONMENT[settings.site_env],
            mask=mask_pii,
        )

    def trace_id(self, conversation_id: str) -> str:
        # Seeded by conversation id: one trace per conversation, and retention can find it.
        return self.client.create_trace_id(seed=conversation_id)

    def record(self, rec: TurnRecord) -> None:
        try:
            self._send(rec)
        except Exception:
            log.warning("langfuse export failed", exc_info=True)

    def _send(self, rec: TurnRecord) -> None:
        # user_id is the HMAC visitor key, never the IP; it gives per-visitor cost.
        with (
            propagate_attributes(
                user_id=rec.visitor, session_id=rec.conversation_id, trace_name="ask-agent"
            ),
            self.client.start_as_current_observation(
                trace_context={"trace_id": self.trace_id(rec.conversation_id)},
                name=f"turn-{rec.turn_index}",
                as_type="generation",
                model=rec.model,
                input=mask_pii(data=rec.question),
                metadata={
                    "outcome": rec.outcome,
                    "limit_name": rec.limit_name,
                    "flags": list(rec.flags),
                },
            ) as gen,
        ):
            gen.update(
                output=mask_pii(data=rec.answer),
                usage_details={
                    "input": rec.input_tokens or 0,
                    "output": rec.output_tokens or 0,
                    "cache_creation_input": rec.cache_write_tokens or 0,
                    "cache_read_input": rec.cache_read_tokens or 0,
                },
                cost_details={"total": (rec.cost_micro or 0) / 1_000_000},
            )

    def delete_conversations(self, conversation_ids: list[str]) -> None:
        ids = [self.trace_id(c) for c in conversation_ids]
        if ids:
            self.client.api.trace.delete_multiple(trace_ids=ids)

    def flush(self) -> None:
        self.client.flush()
