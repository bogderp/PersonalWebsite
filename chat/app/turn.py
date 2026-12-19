import json
import logging
import time
import unicodedata
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field

from app.botdefence import is_bot_message
from app.deps import Deps
from app.knowledge import estimate_tokens
from app.ledger import Denied, Reservation, cost_micro, worst_case_micro
from app.limits import Conversation
from app.model import Finished, ModelRequest, ProviderError, TextDelta, ToolCall, Usage
from app.recorder import TurnRecord
from app.redact import StreamRedactor
from app.store import StoreError
from app.tools import TOOLS, ContactCall, SourcesCall, validate_tool_call

log = logging.getLogger(__name__)

# Tools arrive before the stop reason: refusal drops all, max_tokens keeps only a completed
# show_sources (already shown). Task 14: a failed PoW answers bot_suspected plus a NEW challenge.
SLOW_DOWN_S = 2
TOOLS_TOKENS = estimate_tokens(json.dumps(TOOLS))
# Each tool round is answered by a continuation; the cap bounds cost if the model keeps calling.
MAX_ROUNDS = 3


@dataclass(frozen=True)
class SseEvent:
    name: str
    data: dict


@dataclass(frozen=True)
class ChatOnce:
    text: str
    doc_ids: tuple[str, ...]
    usage: Usage


@dataclass
class _Outcome:
    outcome: str = "client_closed"
    limit_name: str | None = None
    answer: str | None = None
    usage: Usage | None = None
    cost: int | None = None
    refusal: bool | None = None
    could_not_answer: bool | None = None
    turn_index: int = 0
    flags: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class _Resolved:
    doc_ids: tuple[str, ...]
    contact: str | None
    flags: tuple[str, ...]


def _clean(message: str) -> str:
    kept = (c for c in message if c in "\n\t" or unicodedata.category(c) != "Cc")
    return "".join(kept).strip()


def _resolve(calls: list[ToolCall], stop: str, known: frozenset[str]) -> _Resolved:
    if stop == "refusal":
        return _Resolved((), None, (f"tools_dropped_{stop}",) if calls else ())
    if stop == "max_tokens":
        kept = [c for c in calls if c.name == "show_sources"]
        flags = (f"tools_dropped_{stop}",) if len(kept) != len(calls) else ()
        return _Resolved(_resolve(kept, "end_turn", known).doc_ids, None, flags)
    ids: list[str] = []
    contact: str | None = None
    flags: list[str] = []
    for call in calls:
        valid = validate_tool_call(call.name, call.input, known)
        if isinstance(valid, SourcesCall):
            ids += [i for i in valid.doc_ids if i not in ids]
            if len(valid.doc_ids) != len(set(call.input["doc_ids"])):
                flags.append("unknown_doc_id")
        elif isinstance(valid, ContactCall):
            contact = contact or valid.reason
        else:
            flags.append("invalid_tool_call")
    return _Resolved(tuple(ids), contact, tuple(flags))


def _add_usage(a: Usage | None, b: Usage) -> Usage:
    if a is None:
        return b
    return Usage(
        a.input + b.input,
        a.cache_write + b.cache_write,
        a.cache_read + b.cache_read,
        a.output + b.output,
    )


def _continues(stop: str, text: list[str], calls: list[ToolCall]) -> bool:
    # Thinking spends from max_tokens, so a round can end there right after a complete tool call.
    if not calls:
        return False
    return stop == "tool_use" or (stop == "max_tokens" and not "".join(text).strip())


def _joint_space(said: str, nxt: str) -> str:
    # Rounds split at a tool call; a mid-word max_tokens cut must not get a space.
    return " " if said and not said[-1].isspace() and not nxt[0].isspace() else ""


def _continuation(req: ModelRequest, text: list[str], calls: list[ToolCall]) -> ModelRequest:
    said = "".join(text)
    blocks: list[dict] = [{"type": "text", "text": said}] if said.strip() else []
    blocks += [{"type": "tool_use", "id": c.id, "name": c.name, "input": c.input} for c in calls]
    results = [{"type": "tool_result", "tool_use_id": c.id, "content": "ok"} for c in calls]
    messages = [
        *req.messages,
        {"role": "assistant", "content": blocks},
        {"role": "user", "content": results},
    ]
    return ModelRequest(req.system, messages, req.max_tokens, req.tool_choice)


def _outcome_event(
    outcome: str, retry_after: int | None = None, field_: str | None = None
) -> SseEvent:
    data: dict = {"outcome": outcome}
    if retry_after is not None:
        data["retry_after"] = retry_after
    if field_ is not None:
        data["field"] = field_
    return SseEvent("outcome", data)


def _provider_outcome(exc: ProviderError) -> tuple[str, int | None]:
    if exc.kind == "spend":
        return "site_budget_exhausted", None
    if exc.kind == "rate":
        return "rate_slow_down", exc.retry_after
    return "agent_unavailable", None


def _history(deps: Deps, conversation_id: str) -> list[dict[str, str]]:
    with deps.store.immediate() as con:
        rows = con.execute(
            "SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY idx",
            (conversation_id,),
        ).fetchall()
    return [{"role": r, "content": c} for r, c in rows]


def _save_exchange(deps: Deps, conversation_id: str, question: str, answer: str) -> None:
    with deps.store.immediate() as con:
        row = con.execute(
            "SELECT COALESCE(MAX(idx), -1) FROM messages WHERE conversation_id = ?",
            (conversation_id,),
        ).fetchone()
        for offset, (role, content) in enumerate((("user", question), ("assistant", answer))):
            con.execute(
                "INSERT INTO messages (conversation_id, idx, role, content) VALUES (?, ?, ?, ?)",
                (conversation_id, row[0] + 1 + offset, role, content),
            )


def _user_turns(deps: Deps, conversation_id: str, visitor: str) -> int | None:
    with deps.store.immediate() as con:
        row = con.execute(
            "SELECT user_turns FROM conversations WHERE id = ? AND visitor = ?",
            (conversation_id, visitor),
        ).fetchone()
    return row[0] if row else None


def _reserve_amount(deps: Deps, history: list[dict[str, str]], question: str) -> int:
    assert deps.knowledge is not None
    prompt = estimate_tokens(deps.knowledge.system_prompt) + TOOLS_TOKENS
    prompt += sum(estimate_tokens(m["content"]) for m in history) + estimate_tokens(question)
    return worst_case_micro(deps.settings.chat_model, prompt, deps.settings.chat_chat_max_tokens)


def _record(deps: Deps, rec: TurnRecord) -> None:
    try:
        deps.recorder.record(rec)
    except Exception:
        log.warning("turn recorder failed", exc_info=True)


async def run_turn(
    deps: Deps,
    *,
    conversation_id: str,
    message: str,
    website: str,
    elapsed: int | None,
    visitor: str,
) -> AsyncIterator[SseEvent]:
    started = time.time()
    st = _Outcome()
    question = _clean(message)
    gate_held = False
    reservation: Reservation | None = None
    try:
        s = deps.settings

        def deny(outcome: str, limit: str | None = None, **kw) -> SseEvent:
            st.outcome, st.limit_name = outcome, limit
            return _outcome_event(outcome, **kw)

        if not 1 <= len(question) <= s.chat_msg_max_chars:
            yield deny("rejected_input", "msg_max_chars", field_="message")
            return

        try:
            turns = _user_turns(deps, conversation_id, visitor)
        except StoreError:
            yield deny("agent_unavailable", "store_unreadable")
            return
        if is_bot_message(website, elapsed, turns == 0, s.chat_first_message_min_ms):
            st.outcome, st.refusal = "bot_suspected", False
            yield SseEvent("text", {"delta": deps.copy.canned.bot_reply})
            yield SseEvent("done", {"message_id": uuid.uuid4().hex, "refusal": False})
            return

        # Before admit_message so a refused double submit does not spend a turn.
        if not deps.stream_gate.acquire(visitor):
            yield deny("rate_slow_down", "streams_per_visitor", retry_after=SLOW_DOWN_S)
            return
        gate_held = True

        model, knowledge = deps.model, deps.knowledge
        if model is None or knowledge is None:
            yield deny("agent_unavailable", "not_configured")
            return
        if deps.ledger.provider_blocked(time.time()):
            yield deny("site_budget_exhausted", "provider_blocked")
            return

        admitted = deps.limits.admit_message(conversation_id, visitor, time.time())
        if isinstance(admitted, Denied):
            yield deny(admitted.outcome, admitted.limit_name, retry_after=admitted.retry_after)
            return
        assert isinstance(admitted, Conversation)
        st.turn_index = admitted.user_turns

        try:
            history = _history(deps, conversation_id)
        except StoreError:
            yield deny("agent_unavailable", "store_unreadable")
            return
        held = deps.ledger.reserve("chat", _reserve_amount(deps, history, question), time.time())
        if isinstance(held, Denied):
            yield deny(held.outcome, held.limit_name, retry_after=held.retry_after)
            return
        reservation = held

        req = ModelRequest(
            system=knowledge.system_prompt,
            messages=[*history, {"role": "user", "content": question}],
            max_tokens=s.chat_chat_max_tokens,
        )
        text: list[str] = []
        calls: list[ToolCall] = []
        shown: list[str] = []
        final: Finished | None = None
        usage_total: Usage | None = None
        cost_total = 0
        after_tool_use = False
        try:
            for _ in range(MAX_ROUNDS):
                round_text: list[str] = []
                round_calls: list[ToolCall] = []
                final = None
                redactor = StreamRedactor()
                joint = after_tool_use
                async for ev in model.stream(req):
                    if isinstance(ev, TextDelta):
                        safe = redactor.feed(ev.text)
                        if safe and joint:
                            joint = False
                            safe = _joint_space("".join(text + round_text), safe) + safe
                        if safe:
                            round_text.append(safe)
                            yield SseEvent("text", {"delta": safe})
                    elif isinstance(ev, ToolCall):
                        if held := redactor.flush():
                            round_text.append(held)
                            yield SseEvent("text", {"delta": held})
                        round_calls.append(ev)
                        early = validate_tool_call(ev.name, ev.input, knowledge.doc_ids)
                        if isinstance(early, SourcesCall):
                            for doc_id in early.doc_ids:
                                if doc_id not in shown:
                                    shown.append(doc_id)
                                    title = knowledge.title_of(doc_id)
                                    yield SseEvent("source", {"doc_id": doc_id, "title": title})
                    elif isinstance(ev, Finished):
                        final = ev
                tail = redactor.flush()
                if tail:
                    round_text.append(tail)
                    yield SseEvent("text", {"delta": tail})
                text += round_text
                calls += round_calls
                if final is None:
                    break
                usage_total = _add_usage(usage_total, final.usage)
                cost_total += cost_micro(s.chat_model, final.usage)
                if not _continues(final.stop_reason, round_text, round_calls):
                    break
                after_tool_use = final.stop_reason == "tool_use"
                req = _continuation(req, round_text, round_calls)
        except ProviderError as exc:
            if exc.kind == "spend":
                deps.ledger.block_provider(time.time() + 3600)
            outcome, retry = _provider_outcome(exc)
            yield deny(outcome, f"provider_{exc.kind}", retry_after=retry)
            return
        except Exception:
            log.warning("model stream failed", exc_info=True)
            yield deny("agent_unavailable", "provider_error")
            return
        if final is None or usage_total is None:
            yield deny("agent_unavailable", "stream_incomplete")
            return

        st.usage = usage_total
        st.cost = cost_total
        deps.ledger.settle(reservation, st.cost)
        if not "".join(text).strip() and final.stop_reason != "refusal":
            st.answer = ""
            yield deny("agent_unavailable", "empty_answer")
            return
        resolved = _resolve(calls, final.stop_reason, knowledge.doc_ids)
        answer = "".join(text)
        st.answer, st.flags = answer, list(resolved.flags)
        st.refusal = not resolved.doc_ids
        st.could_not_answer = st.refusal or resolved.contact == "unanswered"
        st.outcome = "off_topic" if st.refusal else "answered"
        if answer:
            try:
                _save_exchange(deps, conversation_id, question, answer)
            except StoreError:
                st.flags.append("history_not_saved")

        if resolved.contact:
            yield SseEvent("contact", {"reason": resolved.contact})
        yield SseEvent("sources", {"doc_ids": list(resolved.doc_ids)})
        yield SseEvent("done", {"message_id": uuid.uuid4().hex, "refusal": st.refusal})
    finally:
        if gate_held:
            deps.stream_gate.release(visitor)
        usage = st.usage
        _record(
            deps,
            TurnRecord(
                id=uuid.uuid4().hex,
                conversation_id=conversation_id,
                turn_index=st.turn_index,
                ts=int(started),
                visitor=visitor,
                question=question,
                answer=st.answer,
                model=deps.settings.chat_model if usage else None,
                input_tokens=usage.input if usage else None,
                cache_write_tokens=usage.cache_write if usage else None,
                cache_read_tokens=usage.cache_read if usage else None,
                output_tokens=usage.output if usage else None,
                cost_micro=st.cost,
                latency_ms=int((time.time() - started) * 1000),
                outcome=st.outcome,
                limit_name=st.limit_name,
                refusal=st.refusal,
                flags=tuple(st.flags),
                could_not_answer=st.could_not_answer,
            ),
        )


async def chat_once(deps: Deps, question: str) -> ChatOnce:
    knowledge = deps.knowledge
    if deps.model is None or knowledge is None:
        raise RuntimeError("model or knowledge export missing")
    req = ModelRequest(
        system=knowledge.system_prompt,
        messages=[{"role": "user", "content": question}],
        max_tokens=deps.settings.chat_chat_max_tokens,
    )
    text: list[str] = []
    calls: list[ToolCall] = []
    final: Finished | None = None
    redactor = StreamRedactor()
    async for ev in deps.model.stream(req):
        if isinstance(ev, TextDelta):
            text.append(redactor.feed(ev.text))
        elif isinstance(ev, ToolCall):
            calls.append(ev)
        elif isinstance(ev, Finished):
            final = ev
    if final is None:
        raise RuntimeError("model stream ended without a Finished event")
    text.append(redactor.flush())
    resolved = _resolve(calls, final.stop_reason, knowledge.doc_ids)
    return ChatOnce("".join(text), resolved.doc_ids, final.usage)
