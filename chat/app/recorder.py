from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class TurnRecord:
    id: str
    conversation_id: str
    turn_index: int
    ts: int
    visitor: str
    question: str
    answer: str | None = None
    model: str | None = None
    input_tokens: int | None = None
    cache_write_tokens: int | None = None
    cache_read_tokens: int | None = None
    output_tokens: int | None = None
    cost_micro: int | None = None
    latency_ms: int | None = None
    outcome: str | None = None
    limit_name: str | None = None
    refusal: bool | None = None
    flags: tuple[str, ...] = ()
    could_not_answer: bool | None = None
    # Stage B columns, null until then.
    page_kind: str | None = None
    component_types: str | None = None
    title: str | None = None
    page_json: str | None = None
    validation_json: str | None = None
    caption_rejections: int | None = None
    clamps: int | None = None


class Recorder(Protocol):
    def record(self, rec: TurnRecord) -> None: ...


class NullRecorder:
    def record(self, rec: TurnRecord) -> None:
        return None
