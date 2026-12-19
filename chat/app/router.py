import json
import time
from collections.abc import AsyncIterator

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from starlette.background import BackgroundTask

from app.botdefence import issue_challenge, verify_solution
from app.config import get_settings
from app.deps import Deps
from app.ledger import Denied
from app.status import compute_state
from app.store import StoreError
from app.turn import SseEvent, run_turn
from app.visitor import client_ip, visitor_key

MAX_BODY = 4096
HTTP_STATUS = {
    "conversation_limit": 429,
    "visitor_daily_limit": 429,
    "rate_slow_down": 429,
    "site_budget_exhausted": 503,
    "off_topic": 200,
    "rejected_input": 422,
    "agent_unavailable": 503,
    "bot_suspected": 200,
    "page_limit": 429,
    "page_budget_exhausted": 503,
    "page_invalid": 502,
    "page_expired": 410,
}
NO_STORE = {"Cache-Control": "no-store"}
SSE_HEADERS = {**NO_STORE, "X-Accel-Buffering": "no"}

router = APIRouter(prefix="/api/chat")


def outcome_response(outcome: str, status: int | None = None, **extra: object) -> JSONResponse:
    body = {"outcome": outcome, **{k: v for k, v in extra.items() if v is not None}}
    headers = dict(NO_STORE)
    if "retry_after" in body:
        headers["Retry-After"] = str(body["retry_after"])
    return JSONResponse(body, status_code=status or HTTP_STATUS[outcome], headers=headers)


def _rejected(field: str) -> JSONResponse:
    return outcome_response("rejected_input", field=field)


def _frame(ev: SseEvent) -> bytes:
    return f"event: {ev.name}\ndata: {json.dumps(ev.data, ensure_ascii=False)}\n\n".encode()


async def _read_json(request: Request) -> dict | JSONResponse:
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_BODY:
        return _rejected("body")
    raw = bytearray()
    async for chunk in request.stream():
        raw += chunk
        if len(raw) > MAX_BODY:
            return _rejected("body")
    try:
        body = json.loads(bytes(raw))
    except ValueError:
        return _rejected("body")
    return body if isinstance(body, dict) else _rejected("body")


def _visitor(request: Request, deps: Deps) -> str:
    peer = request.client.host if request.client else ""
    return visitor_key(client_ip(peer, request.headers.get("x-forwarded-for")), deps.secret)


def _fresh_challenge(deps: Deps) -> dict | None:
    try:
        c = issue_challenge(deps.store, deps.settings.chat_pow_bits, time.time())
    except StoreError:
        return None
    return {
        "challenge_id": c.challenge_id,
        "nonce": c.nonce,
        "bits": c.bits,
        "expires_in": c.expires_in,
    }


@router.get("/challenge")
def challenge(request: Request) -> Response:
    deps: Deps | None = request.app.state.deps
    fresh = _fresh_challenge(deps) if deps else None
    if fresh is None:
        return outcome_response("agent_unavailable")
    return JSONResponse(fresh, headers=NO_STORE)


@router.post("/conversation")
async def conversation(request: Request) -> Response:
    deps: Deps | None = request.app.state.deps
    if deps is None:
        return outcome_response("agent_unavailable")
    body = await _read_json(request)
    if isinstance(body, JSONResponse):
        return body
    terms = body.get("terms_version")
    if isinstance(terms, bool) or terms != deps.copy.terms.version:
        return _rejected("terms_version")
    cid, counter = body.get("challenge_id"), body.get("counter")
    if not isinstance(cid, str):
        return _rejected("challenge_id")
    if not isinstance(counter, int) or isinstance(counter, bool):
        return _rejected("counter")
    now = time.time()
    try:
        ok = verify_solution(deps.store, cid, counter, now)
    except StoreError:
        return outcome_response("agent_unavailable")
    if not ok:
        # The challenge is burned either way; the new one lets the client retry at once.
        return outcome_response("bot_suspected", 403, challenge=_fresh_challenge(deps))
    started = deps.limits.start_conversation(_visitor(request, deps), now, terms)
    if isinstance(started, Denied):
        return outcome_response(started.outcome, retry_after=started.retry_after)
    return JSONResponse({"conversation_id": started}, headers=NO_STORE)


def _known_conversation(deps: Deps, conversation_id: str, visitor: str) -> bool:
    with deps.store.immediate() as con:
        row = con.execute(
            "SELECT 1 FROM conversations WHERE id = ? AND visitor = ?", (conversation_id, visitor)
        ).fetchone()
    return row is not None


async def _relay(first: SseEvent, events: AsyncIterator[SseEvent]) -> AsyncIterator[bytes]:
    try:
        yield _frame(first)
        async for ev in events:
            yield _frame(ev)
    finally:
        await events.aclose()  # type: ignore[attr-defined]


async def _close(events: AsyncIterator[SseEvent]) -> None:
    await events.aclose()  # type: ignore[attr-defined]


@router.post("")
async def chat(request: Request) -> Response:
    deps: Deps | None = request.app.state.deps
    if deps is None:
        return outcome_response("agent_unavailable")
    body = await _read_json(request)
    if isinstance(body, JSONResponse):
        return body
    cid, message = body.get("conversation_id"), body.get("message")
    website, elapsed = body.get("website", ""), body.get("elapsed")
    if not isinstance(cid, str):
        return _rejected("conversation_id")
    if not isinstance(message, str):
        return _rejected("message")
    if not isinstance(website, str):
        return _rejected("website")
    if elapsed is not None and (not isinstance(elapsed, int) or isinstance(elapsed, bool)):
        return _rejected("elapsed")
    visitor = _visitor(request, deps)
    try:
        known = _known_conversation(deps, cid, visitor)
    except StoreError:
        return outcome_response("agent_unavailable")
    if not known:
        return outcome_response("bot_suspected", 403)
    events = run_turn(
        deps,
        conversation_id=cid,
        message=message,
        website=website,
        elapsed=elapsed,
        visitor=visitor,
    )
    try:
        first = await anext(events)
    except StopAsyncIteration:
        return outcome_response("agent_unavailable")
    if first.name == "outcome":
        await events.aclose()  # type: ignore[attr-defined]
        return outcome_response(
            first.data["outcome"],
            retry_after=first.data.get("retry_after"),
            field=first.data.get("field"),
        )
    # The background close frees the stream slot if the client drops before the body starts.
    return StreamingResponse(
        _relay(first, events),
        media_type="text/event-stream",
        headers=SSE_HEADERS,
        background=BackgroundTask(_close, events),
    )


@router.get("/status")
def status(request: Request) -> Response:
    deps: Deps | None = request.app.state.deps
    s = request.app.state.settings or get_settings()
    state = compute_state(deps, time.time(), _visitor(request, deps)) if deps else "unavailable"
    limits = {
        "msg_max_chars": s.chat_msg_max_chars,
        "turns_per_conv": s.chat_turns_per_conv,
        "convs_per_visitor_day": s.chat_convs_per_visitor_day,
    }
    return JSONResponse({"state": state, "limits": limits}, headers=NO_STORE)


@router.get("/page/{page_id}")
def page(page_id: str) -> Response:
    resp = outcome_response("page_expired")
    resp.headers["X-Robots-Tag"] = "noindex"
    return resp
