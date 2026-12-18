import time
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import ChatSettings
from app.deps import build_deps
from app.ledger import day_of
from app.main import create_app
from app.status import compute_state
from tests.fakes import FakeModelClient

CONTENT = Path(__file__).resolve().parents[2] / "content" / "example"


def make(tmp_path, *, model=True, knowledge=True, **overrides):
    base = CONTENT if knowledge else tmp_path / "none"
    if not knowledge:
        base.mkdir(parents=True)
        (base / "ask-agent.yaml").write_text((CONTENT / "ask-agent.yaml").read_text())
    settings = ChatSettings(
        data_dir=tmp_path,
        chat_knowledge_dir=base / "knowledge",
        **overrides,
    )
    deps = build_deps(settings, model=FakeModelClient([]) if model else None)
    return deps, TestClient(create_app(settings, deps))


def state(client) -> str:
    return client.get("/api/chat/status").json()["state"]


def test_status_available(tmp_path):
    deps, client = make(tmp_path)
    r = client.get("/api/chat/status")
    assert r.status_code == 200
    assert r.json()["state"] == "available"
    assert compute_state(deps, time.time()) == "available"


def test_status_limits_match_settings_and_change_with_them(tmp_path):
    _, client = make(tmp_path / "a")
    assert client.get("/api/chat/status").json()["limits"] == {
        "msg_max_chars": 600,
        "turns_per_conv": 8,
        "convs_per_visitor_day": 3,
    }
    _, client = make(
        tmp_path / "b", chat_msg_max_chars=300, chat_turns_per_conv=5, chat_convs_per_visitor_day=2
    )
    assert client.get("/api/chat/status").json()["limits"] == {
        "msg_max_chars": 300,
        "turns_per_conv": 5,
        "convs_per_visitor_day": 2,
    }


def test_status_site_limit_when_day_cap_reached(tmp_path):
    deps, client = make(tmp_path, chat_daily_spend_cap="0.01")
    deps.ledger.reserve("chat", 5_000, time.time())
    assert state(client) == "available"
    deps.ledger.reserve("chat", 5_000, time.time())
    assert state(client) == "site_limit"


def test_status_site_limit_when_global_request_cap_reached(tmp_path):
    deps, client = make(tmp_path, chat_reqs_global_day=1)
    with deps.store.immediate() as con:
        con.execute(
            "INSERT INTO counters (key, window, n) VALUES ('req:global', ?, 1)",
            (day_of(time.time()),),
        )
    assert state(client) == "site_limit"


def test_status_unavailable_without_key_without_export_and_on_store_error(tmp_path):
    assert state(make(tmp_path / "a", model=False)[1]) == "unavailable"
    assert state(make(tmp_path / "b", knowledge=False)[1]) == "unavailable"
    deps, client = make(tmp_path / "c")
    deps.store.path.unlink()
    deps.store.path.mkdir()
    assert state(client) == "unavailable"


def test_status_unavailable_when_deps_failed_to_load(tmp_path):
    client = TestClient(create_app(ChatSettings(data_dir=tmp_path)))
    assert state(client) == "unavailable"


def test_status_is_no_store(tmp_path):
    _, client = make(tmp_path)
    assert client.get("/api/chat/status").headers["cache-control"] == "no-store"


def test_status_site_limit_after_provider_spend_block(tmp_path):
    deps, client = make(tmp_path)
    deps.ledger.block_provider(time.time() + 3600)
    assert state(client) == "site_limit"
