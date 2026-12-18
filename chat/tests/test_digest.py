import time
from datetime import UTC, datetime
from pathlib import Path

import pytest

from app import digest
from app.config import ChatSettings
from app.deps import build_deps
from app.model import Finished, ProviderError, TextDelta, Usage
from tests.fakes import FakeModelClient

CONTENT = Path(__file__).resolve().parents[2] / "content" / "example"
WEEK = "2026-W50"  # Mon 2026-12-07 to Sun 2026-12-13
INSIDE = datetime(2026, 12, 9, 12, tzinfo=UTC).timestamp()
OUTSIDE = datetime(2026, 12, 16, 12, tzinfo=UTC).timestamp()
NOW = datetime(2026, 12, 14, 8, tzinfo=UTC).timestamp()  # Monday of W51, after 07:00
GROUPS = [TextDelta("Roles: 2\nProjects: 1"), Finished(Usage(500, 0, 0, 40), "end_turn")]


class SpyMailer:
    def __init__(self) -> None:
        self.sent: list[tuple[str, str, str]] = []

    def send(self, subject: str, body: str, reply_to: str) -> None:
        self.sent.append((subject, body, reply_to))


def make(tmp_path, script=None, mailer=None, **settings):
    s = ChatSettings(
        data_dir=tmp_path,
        chat_knowledge_dir=CONTENT / "knowledge",
        contact_to="owner@example.com",
        **settings,
    )
    fake = FakeModelClient(script if script is not None else [GROUPS])
    return build_deps(s, model=fake, mailer=mailer)


def add_turn(deps, n, ts=INSIDE, question="What roles?", **cols):
    row = {
        "id": f"t{n}",
        "conversation_id": "c",
        "turn_index": n,
        "ts": int(ts),
        "visitor": "v",
        "question": question,
        **cols,
    }
    with deps.store.immediate() as con:
        con.execute(
            f"INSERT INTO turns ({', '.join(row)}) VALUES ({', '.join('?' * len(row))})",
            tuple(row.values()),
        )


def ledger_rows(deps):
    with deps.store.immediate() as con:
        return con.execute("SELECT kind, settled_micro FROM ledger").fetchall()


def section(text: str, heading: str) -> str:
    return text.split(f"## {heading}")[1].split("\n## ")[0]


async def test_digest_has_the_four_headings(tmp_path):
    deps = make(tmp_path)
    add_turn(deps, 1)
    text = await digest.build_digest(deps, WEEK, NOW)
    for h in ("## Top topics", "## Unanswered questions", "## Limit hits", "## Pages generated"):
        assert h in text
    assert "Roles: 2" in text


async def test_unanswered_lists_only_could_not_answer_rows_from_the_week(tmp_path):
    deps = make(tmp_path)
    add_turn(deps, 1, question="Unanswered in week", could_not_answer=1)
    add_turn(deps, 2, question="Answered in week", could_not_answer=0)
    add_turn(deps, 3, ts=OUTSIDE, question="Unanswered next week", could_not_answer=1)
    text = await digest.build_digest(deps, WEEK, NOW)
    unanswered = section(text, "Unanswered questions")
    assert "Unanswered in week" in unanswered
    assert "Answered in week" not in unanswered
    assert "Unanswered next week" not in text


async def test_limit_hits_are_counted_by_limit_name(tmp_path):
    deps = make(tmp_path)
    for n, name in enumerate(["day_dollars", "day_dollars", "conv_turns"]):
        add_turn(deps, n, outcome="site_budget_exhausted", limit_name=name)
    add_turn(deps, 9, outcome="answered")
    hits = section(await digest.build_digest(deps, WEEK, NOW), "Limit hits")
    assert "day_dollars: 2" in hits
    assert "conv_turns: 1" in hits


async def test_pages_generated_counts_rows_with_a_page_kind(tmp_path):
    deps = make(tmp_path)
    add_turn(deps, 1)
    assert "0" in section(await digest.build_digest(deps, WEEK, NOW), "Pages generated")
    add_turn(deps, 2, page_kind="timeline")
    assert "1" in section(await digest.build_digest(deps, WEEK, NOW), "Pages generated")


async def test_grouping_call_is_reserved_and_settled_as_kind_digest(tmp_path):
    deps = make(tmp_path)
    add_turn(deps, 1)
    await digest.build_digest(deps, WEEK, NOW)
    [(kind, settled)] = ledger_rows(deps)
    assert kind == "digest"
    assert settled and settled > 0


async def test_model_failure_still_writes_and_sends_the_digest(tmp_path):
    mailer = SpyMailer()
    deps = make(tmp_path, [[ProviderError("unavailable")]], mailer)
    add_turn(deps, 1, question="Hard one", could_not_answer=1)
    await digest.tick(deps, NOW)
    body = (tmp_path / "digests" / f"{WEEK}.md").read_text()
    assert "grouping skipped" in section(body, "Top topics")
    assert "Hard one" in body
    assert len(mailer.sent) == 1


async def test_budget_denied_skips_grouping_but_writes_the_digest(tmp_path):
    deps = make(tmp_path, chat_daily_spend_cap=0.0)
    add_turn(deps, 1)
    text = await digest.build_digest(deps, WEEK, NOW)
    assert "grouping skipped" in text
    assert deps.model.requests == []


async def test_runs_once_per_week_and_emails_once(tmp_path, freezer):
    mailer = SpyMailer()
    deps = make(tmp_path, [GROUPS, GROUPS], mailer)
    add_turn(deps, 1)
    freezer.move_to("2026-12-14 06:59:00")
    assert not await digest.tick(deps, time.time())
    freezer.move_to("2026-12-14 07:00:00")
    assert await digest.tick(deps, time.time())
    freezer.move_to("2026-12-14 08:00:00")
    assert not await digest.tick(deps, time.time())
    freezer.move_to("2026-12-15 09:00:00")
    assert not await digest.tick(deps, time.time())
    assert len(mailer.sent) == 1
    subject, _, reply_to = mailer.sent[0]
    assert WEEK in subject
    assert reply_to == "owner@example.com"
    freezer.move_to("2026-12-21 07:00:00")
    assert await digest.tick(deps, time.time())
    assert len(mailer.sent) == 2


async def test_without_a_mailer_it_still_writes_the_file(tmp_path):
    deps = make(tmp_path)
    add_turn(deps, 1)
    assert await digest.tick(deps, NOW)
    assert (tmp_path / "digests" / f"{WEEK}.md").exists()


async def test_mailer_failure_does_not_stop_the_job(tmp_path):
    class Broken:
        def send(self, subject, body, reply_to):
            raise OSError("smtp down")

    deps = make(tmp_path, mailer=Broken())
    assert await digest.tick(deps, NOW)
    assert not await digest.tick(deps, NOW)


@pytest.mark.parametrize("hour", [0, 6])
async def test_monday_before_seven_utc_waits(tmp_path, hour):
    deps = make(tmp_path)
    at = datetime(2026, 12, 14, hour, 59, tzinfo=UTC).timestamp()
    assert not await digest.tick(deps, at)
