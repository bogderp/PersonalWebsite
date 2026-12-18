import json
import sqlite3
from contextlib import contextmanager

import pytest

import app.tracking.langfuse_rec as lfmod
from app.config import ChatSettings
from app.recorder import TurnRecord
from app.store import Store
from app.tracking import CompositeRecorder, build_recorder
from app.tracking.langfuse_rec import LangfuseRecorder
from app.tracking.mask import mask_pii
from app.tracking.retention import purge, purge_older_than
from app.tracking.turnlog import SqliteTurnLog

DAY = 86400
RAW_IP = "203.0.113.9"


def make_rec(**kw) -> TurnRecord:
    base = dict(
        id="t1",
        conversation_id="c1",
        turn_index=1,
        ts=1000,
        visitor="vk-abc",
        question="Where did he work? mail me a@b.co",
        answer="At a factory.",
        model="claude-haiku-5-5",
        input_tokens=10,
        cache_write_tokens=2,
        cache_read_tokens=3,
        output_tokens=4,
        cost_micro=1234,
        latency_ms=250,
        outcome="answered",
        limit_name=None,
        refusal=False,
        flags=("off-topic",),
        could_not_answer=False,
    )
    base.update(kw)
    return TurnRecord(**base)


@pytest.fixture
def store(tmp_path) -> Store:
    s = Store(tmp_path / "chat.sqlite3")
    s.init()
    return s


def rows(store: Store, sql: str) -> list[tuple]:
    con = store.connect()
    try:
        return con.execute(sql).fetchall()
    finally:
        con.close()


class FakeObs:
    def __init__(self, kw: dict) -> None:
        self.kw = kw
        self.updates: list[dict] = []

    def update(self, **kw) -> None:
        self.updates.append(kw)


class FakeLangfuse:
    def __init__(self) -> None:
        self.obs: list[FakeObs] = []
        self.flushed = 0
        self.deleted: list[list[str]] = []

    def start_as_current_observation(self, **kw):
        o = FakeObs(kw)
        self.obs.append(o)

        @contextmanager
        def cm():
            yield o

        return cm()

    @staticmethod
    def create_trace_id(*, seed=None) -> str:
        return f"trace-{seed}"

    def flush(self) -> None:
        self.flushed += 1

    @property
    def api(self):
        return self

    @property
    def trace(self):
        return self

    def delete_multiple(self, *, trace_ids) -> None:
        self.deleted.append(list(trace_ids))


@pytest.fixture
def attrs(monkeypatch) -> list[dict]:
    seen: list[dict] = []

    @contextmanager
    def fake_propagate(**kw):
        seen.append(kw)
        yield

    monkeypatch.setattr(lfmod, "propagate_attributes", fake_propagate)
    return seen


def settings(**kw) -> ChatSettings:
    return ChatSettings(_env_file=None, **kw)


def lf_recorder(client, **kw) -> LangfuseRecorder:
    return LangfuseRecorder(settings(**kw), client=client)


def test_turn_row_has_question_answer_usage_cost_latency_outcome_limit_name_flags(store):
    SqliteTurnLog(store).record(make_rec(limit_name="conv", flags=("a", "b")))
    con = store.connect()
    con.row_factory = sqlite3.Row
    r = con.execute("SELECT * FROM turns").fetchone()
    con.close()
    assert r["question"].startswith("Where") and r["answer"] == "At a factory."
    assert (r["input_tokens"], r["cache_write_tokens"], r["cache_read_tokens"]) == (10, 2, 3)
    assert (r["output_tokens"], r["cost_micro"], r["latency_ms"]) == (4, 1234, 250)
    assert (r["outcome"], r["limit_name"], r["model"]) == ("answered", "conv", "claude-haiku-5-5")
    assert r["flags"] == "a,b"
    assert r["page_kind"] is None and r["page_json"] is None and r["clamps"] is None


def test_could_not_answer_and_refusal_flags_are_stored(store):
    SqliteTurnLog(store).record(make_rec(refusal=True, could_not_answer=True))
    assert rows(store, "SELECT refusal, could_not_answer FROM turns") == [(1, 1)]


def test_stdout_line_has_no_question_or_answer_text(store, capsys):
    SqliteTurnLog(store).record(make_rec())
    out = capsys.readouterr().out.strip()
    line = json.loads(out)
    assert line["conversation_id"] == "c1" and line["outcome"] == "answered"
    assert line["cost_micro"] == 1234 and line["latency_ms"] == 250
    assert "factory" not in out and "Where" not in out and "a@b.co" not in out


def test_mask_pii_masks_email_and_phone_in_nested_data():
    data = {"q": ["write a@b.co", {"p": "call +1 312-555-0100 now"}], "n": 5}
    out = mask_pii(data=data)
    flat = json.dumps(out)
    assert "a@b.co" not in flat and "312-555-0100" not in flat
    assert out["n"] == 5 and "write" in flat and "now" in flat


def test_langfuse_gets_masked_input_and_session_id_equal_to_conversation_id(attrs):
    fake = FakeLangfuse()
    lf_recorder(fake).record(make_rec())
    gen = fake.obs[0]
    assert gen.kw["as_type"] == "generation"
    assert "a@b.co" not in json.dumps(gen.kw["input"])
    assert attrs[0]["session_id"] == "c1"
    assert gen.kw["trace_context"] == {"trace_id": "trace-c1"}
    assert gen.kw["model"] == "claude-haiku-5-5"
    upd = gen.updates[0]
    assert upd["usage_details"]["input"] == 10 and upd["usage_details"]["output"] == 4
    assert upd["cost_details"]["total"] == pytest.approx(0.001234)


def test_langfuse_user_id_is_the_visitor_key_and_never_the_ip(attrs):
    fake = FakeLangfuse()
    lf_recorder(fake).record(make_rec(visitor="vk-abc", question=f"my ip is {RAW_IP}"))
    assert attrs[0]["user_id"] == "vk-abc"
    sent = json.dumps([o.kw for o in fake.obs] + [o.updates for o in fake.obs] + attrs)
    assert "vk-abc" in sent and RAW_IP not in sent


def test_langfuse_off_when_either_key_missing(store):
    for kw in ({}, {"langfuse_public_key": "pk"}, {"langfuse_secret_key": "sk"}):
        rec = build_recorder(settings(**kw), store)
        assert not any(isinstance(r, LangfuseRecorder) for r in rec.recorders)
    both = settings(langfuse_public_key="pk", langfuse_secret_key="sk")
    assert any(isinstance(r, LangfuseRecorder) for r in build_recorder(both, store).recorders)


def test_langfuse_environment_maps_prod_dev_local_to_production_staging_development(monkeypatch):
    made: list[dict] = []

    class Spy:
        def __init__(self, **kw) -> None:
            made.append(kw)

    monkeypatch.setattr(lfmod, "Langfuse", Spy)
    for env in ("prod", "dev", "local"):
        LangfuseRecorder(settings(site_env=env, langfuse_public_key="p", langfuse_secret_key="s"))
    assert [m["environment"] for m in made] == ["production", "staging", "development"]
    assert all(m["mask"] is mask_pii for m in made)


def test_recorder_exceptions_never_reach_the_turn(attrs, store):
    class Boom(FakeLangfuse):
        def start_as_current_observation(self, **kw):
            raise RuntimeError("down")

    lf_recorder(Boom()).record(make_rec())
    SqliteTurnLog(Store(store.path.parent / "gone" / "x.sqlite3")).record(make_rec())


def test_purge_deletes_91_day_old_rows_and_keeps_89_day_old_rows(store):
    now = 1_797_508_800
    con = store.connect()
    for cid, age in (("old", 91), ("new", 89)):
        at = now - age * DAY
        con.execute("INSERT INTO conversations VALUES (?, 'v', ?, ?, 1, 1)", (cid, at, at))
        con.execute(
            "INSERT INTO turns (id, conversation_id, turn_index, ts, visitor, question)"
            " VALUES (?, ?, 1, ?, 'v', 'q')",
            (f"t-{cid}", cid, at),
        )
    con.close()
    assert purge_older_than(store, 90, now) == 2
    assert rows(store, "SELECT id FROM turns") == [("t-new",)]
    assert rows(store, "SELECT id FROM conversations") == [("new",)]


def test_purge_also_removes_stored_messages(store):
    now = 1_000_000_000
    con = store.connect()
    con.execute("INSERT INTO conversations VALUES ('old', 'v', 1, 1, 1, 1)")
    con.execute("INSERT INTO conversations VALUES ('new', 'v', ?, ?, 1, 1)", (now, now))
    con.execute("INSERT INTO messages VALUES ('old', 0, 'user', 'hi')")
    con.execute("INSERT INTO messages VALUES ('new', 0, 'user', 'hi')")
    con.close()
    purge_older_than(store, 90, now)
    assert rows(store, "SELECT conversation_id FROM messages") == [("new",)]


def test_purge_deletes_the_traces_of_purged_conversations(store):
    con = store.connect()
    con.execute("INSERT INTO conversations VALUES ('old', 'v', 1, 1, 1, 1)")
    con.close()
    fake = FakeLangfuse()
    purge(store, CompositeRecorder([lf_recorder(fake)]), 90, 1_000_000_000)
    assert fake.deleted == [["trace-old"]]
    assert rows(store, "SELECT id FROM conversations") == []


def test_composite_records_to_every_recorder_even_if_one_fails():
    got: list[str] = []

    class Bad:
        def record(self, rec) -> None:
            raise RuntimeError("x")

    class Good:
        def record(self, rec) -> None:
            got.append(rec.id)

    CompositeRecorder([Bad(), Good()]).record(make_rec())
    assert got == ["t1"]
