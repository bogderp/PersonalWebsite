"""Weekly digest job: groups the previous ISO week's questions and writes and emails a report."""

import asyncio
import logging
import time
from datetime import UTC, datetime, timedelta

from app.deps import Deps
from app.ledger import Denied, cost_micro, worst_case_micro
from app.model import Finished, ModelRequest, ProviderError, TextDelta
from app.store import StoreError

log = logging.getLogger(__name__)

DIGEST_WEEKDAY = 0  # Monday
DIGEST_HOUR_UTC = 7
WAKE_SECONDS = 3600
MAX_TOPICS = 8
MAX_QUESTIONS = 300
QUESTION_CHARS = 200
GROUPING_MAX_TOKENS = 400

SYSTEM = (
    "You group questions that visitors asked a personal website's assistant. "
    f"Reply with at most {MAX_TOPICS} lines, one per topic, formatted 'Topic name: count'. "
    "Most frequent first. Plain text only, no other words."
)


def iso_week(ts: float) -> str:
    y, w, _ = datetime.fromtimestamp(ts, UTC).isocalendar()
    return f"{y}-W{w:02d}"


def _bounds(week: str) -> tuple[int, int]:
    y, w = week.split("-W")
    start = datetime.fromisocalendar(int(y), int(w), 1).replace(tzinfo=UTC)
    return int(start.timestamp()), int((start + timedelta(days=7)).timestamp())


def _line(text: str) -> str:
    return " ".join(text.split())[:QUESTION_CHARS]


async def _group(deps: Deps, questions: list[str], now: float) -> str:
    skipped = "grouping skipped"
    if not questions:
        return "No questions this week."
    if deps.model is None:
        return skipped
    prompt = "\n".join(f"- {q}" for q in questions)
    model = deps.settings.chat_model
    # Rough 3 chars per token keeps the reserve above the real cost.
    reserve = worst_case_micro(model, len(prompt) // 3 + len(SYSTEM) // 3, GROUPING_MAX_TOKENS)
    held = deps.ledger.reserve("digest", reserve, now)
    if isinstance(held, Denied):
        return skipped
    req = ModelRequest(
        system=SYSTEM,
        messages=[{"role": "user", "content": prompt}],
        max_tokens=GROUPING_MAX_TOKENS,
    )
    parts: list[str] = []
    final: Finished | None = None
    try:
        async for ev in deps.model.stream(req):
            if isinstance(ev, TextDelta):
                parts.append(ev.text)
            elif isinstance(ev, Finished):
                final = ev
    except ProviderError:
        return skipped
    except Exception:
        log.warning("digest grouping failed", exc_info=True)
        return skipped
    if final is not None:
        deps.ledger.settle(held, cost_micro(model, final.usage))
    lines = [ln.strip() for ln in "".join(parts).splitlines() if ln.strip()]
    return "\n".join(f"- {ln.lstrip('-* ')}" for ln in lines[:MAX_TOPICS]) or skipped


def _query(deps: Deps, week: str) -> tuple[list[str], list[str], dict[str, int], int]:
    lo, hi = _bounds(week)
    with deps.store.immediate() as con:
        questions = [
            r[0]
            for r in con.execute(
                "SELECT question FROM turns WHERE ts >= ? AND ts < ? ORDER BY ts LIMIT ?",
                (lo, hi, MAX_QUESTIONS),
            )
        ]
        unanswered = [
            r[0]
            for r in con.execute(
                "SELECT question FROM turns WHERE ts >= ? AND ts < ? AND could_not_answer = 1 "
                "ORDER BY ts",
                (lo, hi),
            )
        ]
        hits = dict(
            con.execute(
                "SELECT limit_name, COUNT(*) FROM turns WHERE ts >= ? AND ts < ? "
                "AND limit_name IS NOT NULL GROUP BY limit_name ORDER BY COUNT(*) DESC, limit_name",
                (lo, hi),
            ).fetchall()
        )
        pages = con.execute(
            "SELECT COUNT(*) FROM turns WHERE ts >= ? AND ts < ? AND page_kind IS NOT NULL",
            (lo, hi),
        ).fetchone()[0]
    return [_line(q) for q in questions], [_line(q) for q in unanswered], hits, int(pages)


async def build_digest(deps: Deps, week: str, now: float) -> str:
    questions, unanswered, hits, pages = _query(deps, week)
    topics = await _group(deps, questions, now)
    unanswered_md = "\n".join(f"- {q}" for q in unanswered) or "None."
    hits_md = "\n".join(f"- {k}: {n}" for k, n in hits.items()) or "None."
    return (
        f"# Ask-agent digest {week}\n\n"
        f"Questions asked: {len(questions)}\n\n"
        f"## Top topics\n\n{topics}\n\n"
        f"## Unanswered questions\n\n{unanswered_md}\n\n"
        f"## Limit hits\n\n{hits_md}\n\n"
        f"## Pages generated\n\n{pages}\n"
    )


def _last_week(deps: Deps) -> str | None:
    with deps.store.immediate() as con:
        row = con.execute("SELECT value FROM kv WHERE key = 'last_digest_week'").fetchone()
    return row[0] if row else None


def _record_week(deps: Deps, week: str) -> None:
    with deps.store.immediate() as con:
        con.execute(
            "INSERT INTO kv (key, value) VALUES ('last_digest_week', ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (week,),
        )


async def tick(deps: Deps, now: float) -> bool:
    """Digests the previous ISO week once, on Monday from 07:00 UTC. True when it ran."""
    at = datetime.fromtimestamp(now, UTC)
    if at.weekday() != DIGEST_WEEKDAY or at.hour < DIGEST_HOUR_UTC:
        return False
    week = iso_week(now - 7 * 86400)
    try:
        if _last_week(deps) == week:
            return False
        body = await build_digest(deps, week, now)
        out = deps.settings.data_dir / "digests"
        out.mkdir(parents=True, exist_ok=True)
        (out / f"{week}.md").write_text(body, encoding="utf-8")
        if deps.mailer is not None:
            try:
                await asyncio.to_thread(
                    deps.mailer.send,
                    f"Ask-agent digest {week}",
                    body,
                    deps.settings.contact_to,
                )
            except Exception:
                # The file is written; a retry every hour would only repeat a failing send.
                log.warning("digest email failed", exc_info=True)
        _record_week(deps, week)
    except StoreError, OSError:
        log.warning("digest failed", exc_info=True)
        return False
    return True


async def run(deps: Deps) -> None:
    while True:
        try:
            await tick(deps, time.time())
        except Exception:
            log.warning("digest tick failed", exc_info=True)
        await asyncio.sleep(WAKE_SECONDS)
