import json
import time
from pathlib import Path

from app.config import ChatSettings
from app.deps import Deps, build_deps
from app.ledger import cost_micro
from app.model import Finished, ProviderError, TextDelta, ToolCall, Usage
from app.recorder import TurnRecord
from app.store import Store, StoreError
from app.tools import TOOLS
from app.turn import SseEvent, chat_once, run_turn
from tests.fakes import FakeModelClient

CONTENT = Path(__file__).resolve().parents[2] / "content" / "example"
USAGE = Usage(input=1000, cache_write=0, cache_read=4000, output=50)


class ListRecorder:
    def __init__(self) -> None:
        self.records: list[TurnRecord] = []

    def record(self, rec: TurnRecord) -> None:
        self.records.append(rec)


def finished(stop: str = "end_turn", usage: Usage = USAGE) -> Finished:
    return Finished(usage, stop)


def answer(*text: str, ids=("roles",), stop: str = "end_turn") -> list:
    return [
        ToolCall("show_sources", {"doc_ids": list(ids)}),
        *[TextDelta(t) for t in text],
        finished(stop),
    ]


def make(tmp_path, script, **overrides):
    settings = ChatSettings(
        data_dir=tmp_path, chat_knowledge_dir=CONTENT / "knowledge", **overrides
    )
    fake = FakeModelClient(script)
    deps = build_deps(settings, model=fake)
    deps.recorder = ListRecorder()
    return deps, fake


def new_conv(deps: Deps, visitor: str = "v") -> str:
    cid = deps.limits.start_conversation(visitor, time.time(), 1)
    assert isinstance(cid, str)
    return cid


def turn(deps, cid, message="What did he build?", *, visitor="v", website="", elapsed=5000):
    return run_turn(
        deps,
        conversation_id=cid,
        message=message,
        website=website,
        elapsed=elapsed,
        visitor=visitor,
    )


async def drain(deps, cid, *args, **kwargs):
    return [e async for e in turn(deps, cid, *args, **kwargs)]


def names(events: list[SseEvent]) -> list[str]:
    return [e.name for e in events]


def ledger_rows(deps: Deps):
    with deps.store.immediate() as con:
        return con.execute("SELECT reserved_micro, settled_micro FROM ledger").fetchall()


async def test_full_turn_streams_text_then_sources_then_done(tmp_path):
    deps, _ = make(tmp_path, [answer("Hello ", "there")])
    events = await drain(deps, new_conv(deps))
    assert names(events) == ["source", "text", "text", "sources", "done"]
    assert [e.data["delta"] for e in events[1:3]] == ["Hello ", "there"]
    assert events[0].data == {"doc_id": "roles", "title": "Roles and responsibilities"}
    assert events[3].data == {"doc_ids": ["roles"]}
    assert events[4].data["refusal"] is False and events[4].data["message_id"]


async def test_text_is_yielded_before_the_model_stream_finishes(tmp_path):
    log: list[str] = []

    class Spy(FakeModelClient):
        async def stream(self, req):
            yield ToolCall("show_sources", {"doc_ids": ["roles"]})
            yield TextDelta("first ")
            log.append("model:resumed")
            yield finished()

    deps, _ = make(tmp_path, [])
    deps.model = Spy([])
    async for e in turn(deps, new_conv(deps)):
        log.append(f"event:{e.name}")
    assert log.index("event:text") < log.index("model:resumed")


async def test_control_characters_are_stripped_before_the_model_sees_them(tmp_path):
    deps, fake = make(tmp_path, [answer("ok")])
    await drain(deps, new_conv(deps), "he\x00llo\x07 wor\x1bld")
    assert fake.requests[0].messages[-1] == {"role": "user", "content": "hello world"}


async def test_600_code_points_pass_and_601_is_rejected_input_with_field_message(tmp_path):
    deps, fake = make(tmp_path, [answer("ok")])
    cid = new_conv(deps)
    long = await drain(deps, cid, "x" * 601)
    assert long == [SseEvent("outcome", {"outcome": "rejected_input", "field": "message"})]
    ok = await drain(deps, cid, "\U0001f600" * 600)
    assert names(ok)[-1] == "done"
    assert len(fake.requests) == 1


async def test_message_empty_after_stripping_is_rejected_input(tmp_path):
    deps, fake = make(tmp_path, [])
    events = await drain(deps, new_conv(deps), "\x00\x01  \n ")
    assert events == [SseEvent("outcome", {"outcome": "rejected_input", "field": "message"})]
    assert fake.requests == []


async def test_honeypot_answers_with_canned_reply_and_no_model_call(tmp_path):
    deps, fake = make(tmp_path, [])
    events = await drain(deps, new_conv(deps), website="http://spam")
    assert names(events) == ["text", "done"]
    assert events[0].data["delta"] == deps.copy.canned.bot_reply
    assert fake.requests == []
    assert deps.recorder.records[0].outcome == "bot_suspected"


async def test_fast_first_message_is_treated_as_a_bot(tmp_path):
    deps, fake = make(tmp_path, [])
    events = await drain(deps, new_conv(deps), elapsed=10)
    assert events[0].data["delta"] == deps.copy.canned.bot_reply
    assert fake.requests == []


async def test_elapsed_is_client_reported_since_mount_not_since_conversation_creation(tmp_path):
    deps, fake = make(tmp_path, [answer("a")])
    events = await drain(deps, new_conv(deps), elapsed=2000)
    assert events[0].data.get("delta") != deps.copy.canned.bot_reply
    assert len(fake.requests) == 1


async def test_unknown_doc_id_is_dropped_from_source_and_sources(tmp_path):
    deps, _ = make(tmp_path, [answer("a", ids=("roles", "made-up"))])
    events = await drain(deps, new_conv(deps))
    assert [e.data["doc_id"] for e in events if e.name == "source"] == ["roles"]
    assert next(e for e in events if e.name == "sources").data == {"doc_ids": ["roles"]}


async def test_wrong_case_contact_reason_emits_no_contact_event(tmp_path):
    script = [[ToolCall("offer_contact", {"reason": "Hire"}), TextDelta("x"), finished()]]
    deps, _ = make(tmp_path, script)
    assert "contact" not in names(await drain(deps, new_conv(deps)))


async def test_valid_contact_reason_emits_contact_event(tmp_path):
    script = [
        [
            ToolCall("show_sources", {"doc_ids": ["roles"]}),
            ToolCall("offer_contact", {"reason": "hire"}),
            TextDelta("x"),
            finished(),
        ]
    ]
    deps, _ = make(tmp_path, script)
    events = await drain(deps, new_conv(deps))
    assert names(events) == ["source", "text", "contact", "sources", "done"]
    assert events[2].data == {"reason": "hire"}


async def test_max_tokens_stop_keeps_text_and_completed_sources_and_drops_contact(tmp_path):
    script = [
        [
            ToolCall("show_sources", {"doc_ids": ["roles"]}),
            ToolCall("offer_contact", {"reason": "hire"}),
            TextDelta("partial"),
            finished("max_tokens"),
        ]
    ]
    deps, _ = make(tmp_path, script)
    events = await drain(deps, new_conv(deps))
    assert names(events) == ["source", "text", "sources", "done"]
    assert events[2].data == {"doc_ids": ["roles"]}
    assert events[3].data["refusal"] is False
    assert "tools_dropped_max_tokens" in deps.recorder.records[0].flags


async def test_truncated_show_sources_yields_no_source(tmp_path):
    script = [[TextDelta("x"), ToolCall("show_sources", {}), finished("max_tokens")]]
    deps, _ = make(tmp_path, script)
    events = await drain(deps, new_conv(deps))
    assert names(events) == ["text", "sources", "done"]
    assert events[1].data == {"doc_ids": []} and events[2].data["refusal"] is True


async def test_show_sources_after_text_is_emitted_where_it_arrives(tmp_path):
    script = [[TextDelta("a"), ToolCall("show_sources", {"doc_ids": ["roles"]}), finished()]]
    deps, _ = make(tmp_path, script)
    assert names(await drain(deps, new_conv(deps))) == ["text", "source", "sources", "done"]


async def test_refusal_after_show_sources_empties_sources_and_sets_refusal(tmp_path):
    deps, _ = make(tmp_path, [answer("no", stop="refusal")])
    events = await drain(deps, new_conv(deps))
    assert names(events) == ["source", "text", "sources", "done"]
    assert events[2].data == {"doc_ids": []} and events[3].data["refusal"] is True


async def test_no_valid_source_sets_done_refusal_and_could_not_answer(tmp_path):
    deps, _ = make(tmp_path, [[TextDelta("I do not know"), finished()]])
    events = await drain(deps, new_conv(deps))
    assert events[-1].name == "done" and events[-1].data["refusal"] is True
    rec = deps.recorder.records[0]
    assert rec.refusal is True and rec.could_not_answer is True


async def test_denied_before_the_stream_yields_one_outcome_event_first(tmp_path):
    deps, fake = make(tmp_path, [], chat_turns_per_conv=0)
    events = await drain(deps, new_conv(deps))
    assert events == [SseEvent("outcome", {"outcome": "conversation_limit"})]
    assert fake.requests == [] and deps.stream_gate.active == {}


async def test_budget_denial_yields_site_budget_exhausted(tmp_path):
    deps, fake = make(tmp_path, [], chat_daily_spend_cap=0)
    events = await drain(deps, new_conv(deps))
    assert events == [SseEvent("outcome", {"outcome": "site_budget_exhausted"})]
    assert fake.requests == []


async def test_blocked_provider_is_site_budget_exhausted_without_a_call(tmp_path):
    deps, fake = make(tmp_path, [])
    deps.ledger.block_provider(time.time() + 3600)
    events = await drain(deps, new_conv(deps))
    assert events[0].data["outcome"] == "site_budget_exhausted"
    assert fake.requests == []


async def test_provider_spend_error_mid_stream_yields_outcome_and_blocks_the_provider(tmp_path):
    deps, _ = make(tmp_path, [[TextDelta("par "), ProviderError("spend")]])
    events = await drain(deps, new_conv(deps))
    assert names(events) == ["text", "outcome"]
    assert events[1].data["outcome"] == "site_budget_exhausted"
    assert deps.ledger.provider_blocked(time.time())
    assert deps.stream_gate.active == {}


async def test_provider_rate_error_is_rate_slow_down_with_retry_after(tmp_path):
    deps, _ = make(tmp_path, [[ProviderError("rate", 7)]])
    events = await drain(deps, new_conv(deps))
    assert events == [SseEvent("outcome", {"outcome": "rate_slow_down", "retry_after": 7})]


async def test_provider_unavailable_is_agent_unavailable(tmp_path):
    deps, _ = make(tmp_path, [[ProviderError("unavailable")]])
    events = await drain(deps, new_conv(deps))
    assert events == [SseEvent("outcome", {"outcome": "agent_unavailable"})]
    assert not deps.ledger.provider_blocked(time.time())


async def test_unexpected_model_exception_is_agent_unavailable(tmp_path):
    deps, _ = make(tmp_path, [[RuntimeError("boom")]])
    events = await drain(deps, new_conv(deps))
    assert events == [SseEvent("outcome", {"outcome": "agent_unavailable"})]


async def test_missing_model_or_knowledge_is_agent_unavailable(tmp_path):
    deps, _ = make(tmp_path, [])
    cid = new_conv(deps)
    deps.model = None
    assert (await drain(deps, cid))[0].data["outcome"] == "agent_unavailable"
    deps.knowledge = None
    assert (await drain(deps, cid))[0].data["outcome"] == "agent_unavailable"


async def test_store_error_is_agent_unavailable_not_an_exception(tmp_path, monkeypatch):
    deps, fake = make(tmp_path, [])
    cid = new_conv(deps)

    def broken(self):
        raise StoreError("disk")

    monkeypatch.setattr(Store, "immediate", broken)
    events = await drain(deps, cid)
    assert events == [SseEvent("outcome", {"outcome": "agent_unavailable"})]
    assert fake.requests == []


async def test_closing_the_generator_keeps_the_reservation_and_frees_the_stream_slot(tmp_path):
    deps, _ = make(tmp_path, [answer("a", "b", "c")])
    gen = turn(deps, new_conv(deps))
    assert (await anext(gen)).name == "source"
    assert deps.stream_gate.active == {"v": 1}
    await gen.aclose()
    assert deps.stream_gate.active == {}
    [(reserved, settled)] = ledger_rows(deps)
    assert reserved > 0 and settled is None
    assert len(deps.recorder.records) == 1


async def test_second_concurrent_stream_for_one_visitor_is_rate_slow_down(tmp_path):
    deps, fake = make(tmp_path, [answer("a", "b")])
    cid = new_conv(deps)
    first = turn(deps, cid, "one")
    await anext(first)
    second = await drain(deps, cid, "two")
    assert len(second) == 1 and second[0].data["outcome"] == "rate_slow_down"
    assert second[0].data["retry_after"] > 0
    assert len(fake.requests) == 1
    async for _ in first:
        pass


async def test_history_is_server_held_and_replayed_as_text_only(tmp_path):
    deps, fake = make(tmp_path, [answer("first answer"), answer("second answer")])
    cid = new_conv(deps)
    await drain(deps, cid, "q1")
    await drain(deps, cid, "q2")
    assert fake.requests[1].messages == [
        {"role": "user", "content": "q1"},
        {"role": "assistant", "content": "first answer"},
        {"role": "user", "content": "q2"},
    ]


async def test_request_uses_the_prompt_and_the_same_tools_every_call(tmp_path):
    deps, fake = make(tmp_path, [answer("a"), answer("b")])
    cid = new_conv(deps)
    await drain(deps, cid, "q1")
    await drain(deps, cid, "q2")
    a, b = fake.requests
    assert a.system == b.system == deps.knowledge.system_prompt
    assert a.tool_choice is None and b.tool_choice is None
    assert a.max_tokens == deps.settings.chat_chat_max_tokens
    # cache_control and the tool list are added by AnthropicClient from this one constant.
    golden = json.loads((Path(__file__).parent / "golden" / "tools.json").read_text())
    assert TOOLS == golden


async def test_ledger_settles_from_reported_usage(tmp_path):
    deps, _ = make(tmp_path, [answer("a")])
    await drain(deps, new_conv(deps))
    [(reserved, settled)] = ledger_rows(deps)
    # 1000 input at 0.10, 4000 cache read at 0.01 and 50 output at 0.50 micro per token
    assert settled == 100 + 40 + 25 and settled < reserved


async def test_recorder_gets_one_record_per_turn_with_outcome_and_flags(tmp_path):
    deps, _ = make(tmp_path, [answer("a", ids=("roles", "nope"))])
    await drain(deps, new_conv(deps), "What?")
    [rec] = deps.recorder.records
    assert (rec.question, rec.answer, rec.outcome) == ("What?", "a", "answered")
    assert rec.model == deps.settings.chat_model
    assert (rec.input_tokens, rec.cache_read_tokens, rec.output_tokens) == (1000, 4000, 50)
    assert rec.turn_index == 1 and rec.visitor == "v"
    assert "unknown_doc_id" in rec.flags


async def test_denied_turn_is_recorded_with_its_limit_name(tmp_path):
    deps, _ = make(tmp_path, [], chat_turns_per_conv=0)
    await drain(deps, new_conv(deps))
    rec = deps.recorder.records[0]
    assert (rec.outcome, rec.limit_name) == ("conversation_limit", "turns_per_conv")


async def test_recorder_failure_never_breaks_the_turn(tmp_path):
    deps, _ = make(tmp_path, [answer("a")])

    class Broken:
        def record(self, rec):
            raise RuntimeError("down")

    deps.recorder = Broken()
    assert (await drain(deps, new_conv(deps)))[-1].name == "done"


async def test_chat_once_skips_limits_ledger_and_history(tmp_path):
    deps, fake = make(tmp_path, [answer("plain", ids=("roles", "nope"))])
    out = await chat_once(deps, "What did he do?")
    assert (out.text, out.doc_ids, out.usage) == ("plain", ("roles",), USAGE)
    assert fake.requests[0].messages == [{"role": "user", "content": "What did he do?"}]
    assert ledger_rows(deps) == []


def tool_first(*calls, stop: str = "tool_use") -> list:
    return [*calls, finished(stop)]


async def test_tool_use_stop_continues_once_and_streams_the_answer(tmp_path):
    src = ToolCall("show_sources", {"doc_ids": ["roles"]}, id="tu_1")
    script = [tool_first(src), [TextDelta("Hello "), TextDelta("there"), finished()]]
    deps, fake = make(tmp_path, script)
    events = await drain(deps, new_conv(deps))
    assert names(events) == ["source", "text", "text", "sources", "done"]
    assert events[-2].data == {"doc_ids": ["roles"]}
    rec = deps.recorder.records[0]
    assert rec.outcome == "answered" and rec.answer == "Hello there"
    follow = fake.requests[1].messages[-2:]
    assert follow[0]["role"] == "assistant" and follow[0]["content"][0]["id"] == "tu_1"
    assert follow[1]["role"] == "user"
    assert follow[1]["content"][0]["type"] == "tool_result"
    assert follow[1]["content"][0]["tool_use_id"] == "tu_1"


async def test_continuation_sums_usage_and_cost_for_both_calls(tmp_path):
    src = ToolCall("show_sources", {"doc_ids": ["roles"]}, id="tu_1")
    second = Usage(input=200, cache_write=0, cache_read=3000, output=80)
    script = [tool_first(src), [TextDelta("ok"), finished(usage=second)]]
    deps, _ = make(tmp_path, script)
    await drain(deps, new_conv(deps))
    rec = deps.recorder.records[0]
    assert (rec.input_tokens, rec.cache_read_tokens, rec.output_tokens) == (1200, 7000, 130)
    expected = cost_micro(deps.settings.chat_model, USAGE) + cost_micro(
        deps.settings.chat_model, second
    )
    assert rec.cost_micro == expected
    assert ledger_rows(deps)[0][1] == expected


async def test_continuation_keeps_contact_from_either_call(tmp_path):
    first = [
        ToolCall("show_sources", {"doc_ids": ["roles"]}, id="a"),
        ToolCall("offer_contact", {"reason": "hire"}, id="b"),
    ]
    deps, _ = make(tmp_path, [tool_first(*first), [TextDelta("Sure"), finished()]])
    events = await drain(deps, new_conv(deps))
    assert names(events) == ["source", "text", "contact", "sources", "done"]


async def test_second_tool_use_round_continues_to_the_answer(tmp_path):
    src = ToolCall("show_sources", {"doc_ids": ["roles"]}, id="a")
    contact = ToolCall("offer_contact", {"reason": "hire"}, id="b")
    script = [tool_first(src), tool_first(contact), [TextDelta("Answer"), finished()]]
    deps, fake = make(tmp_path, script)
    events = await drain(deps, new_conv(deps))
    assert names(events) == ["source", "text", "contact", "sources", "done"]
    assert deps.recorder.records[0].answer == "Answer"
    assert len(fake.requests) == 3


async def test_tool_rounds_stop_at_the_cap(tmp_path):
    def call(i):
        return tool_first(ToolCall("show_sources", {"doc_ids": ["roles"]}, id=f"t{i}"))

    deps, fake = make(tmp_path, [call(i) for i in range(5)])
    await drain(deps, new_conv(deps))
    assert len(fake.requests) == 3


# Live repro: adaptive thinking spent the whole budget before any text, so round one ended
# max_tokens right after show_sources and the turn answered 503 empty_answer.
async def test_max_tokens_after_a_complete_tool_call_and_no_text_continues(tmp_path):
    src = ToolCall("show_sources", {"doc_ids": ["roles"]}, id="a")
    script = [tool_first(src, stop="max_tokens"), [TextDelta("Answer"), finished()]]
    deps, fake = make(tmp_path, script)
    events = await drain(deps, new_conv(deps))
    assert names(events) == ["source", "text", "sources", "done"]
    rec = deps.recorder.records[0]
    assert rec.outcome == "answered" and rec.answer == "Answer"
    assert fake.requests[1].messages[-1]["content"][0]["tool_use_id"] == "a"


async def test_max_tokens_mid_answer_does_not_continue(tmp_path):
    src = ToolCall("show_sources", {"doc_ids": ["roles"]}, id="a")
    deps, fake = make(tmp_path, [[src, TextDelta("cut"), finished("max_tokens")]])
    await drain(deps, new_conv(deps))
    assert len(fake.requests) == 1


async def test_model_that_never_writes_text_is_not_recorded_as_answered(tmp_path):
    src = ToolCall("show_sources", {"doc_ids": ["roles"]}, id="a")
    deps, _ = make(tmp_path, [tool_first(src), [finished()]])
    events = await drain(deps, new_conv(deps))
    rec = deps.recorder.records[0]
    assert rec.outcome == "agent_unavailable" and rec.limit_name == "empty_answer"
    assert names(events) == ["source", "outcome"]
    assert "done" not in names(events)


async def test_empty_end_turn_is_not_recorded_as_answered(tmp_path):
    deps, _ = make(tmp_path, [[finished()]])
    events = await drain(deps, new_conv(deps))
    assert names(events) == ["outcome"]
    assert deps.recorder.records[0].outcome != "answered"


def _round(text: str, stop: str) -> list:
    calls = [ToolCall("show_sources", {"doc_ids": ["roles"]})]
    return [*([TextDelta(text)] if text else []), *calls, finished(stop)]


async def test_round_after_tool_use_gets_one_space_at_the_joint(tmp_path):
    script = [_round("You can get in touch.", "tool_use"), answer("I could only cite three.")]
    deps, _ = make(tmp_path, script)
    events = await drain(deps, new_conv(deps))
    said = "".join(e.data["delta"] for e in events if e.name == "text")
    assert said == "You can get in touch. I could only cite three."
    assert deps.recorder.records[0].answer == said


async def test_round_after_max_tokens_is_joined_without_a_space(tmp_path):
    script = [
        _round("Hel", "tool_use"),
        _round("", "max_tokens"),
        answer("lo"),
    ]
    deps, _ = make(tmp_path, script)
    events = await drain(deps, new_conv(deps))
    assert "".join(e.data["delta"] for e in events if e.name == "text") == "Hello"
