import sqlite3

import pytest

from app.store import Store, StoreError
from app.usage import Usage

TABLES = {"kv", "conversations", "messages", "counters", "ledger", "challenges", "turns"}


def tables(store: Store) -> set[str]:
    con = store.connect()
    try:
        rows = con.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
    finally:
        con.close()
    return {r[0] for r in rows}


def test_init_creates_all_tables(tmp_path):
    store = Store(tmp_path / "sub" / "chat.sqlite3")
    store.init()
    assert TABLES <= tables(store)
    store.init()


def test_wal_mode(tmp_path):
    store = Store(tmp_path / "chat.sqlite3")
    store.init()
    con = store.connect()
    try:
        assert con.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
    finally:
        con.close()


def test_turns_has_stage_b_columns(tmp_path):
    store = Store(tmp_path / "chat.sqlite3")
    store.init()
    con = store.connect()
    try:
        cols = {r[1] for r in con.execute("PRAGMA table_info(turns)")}
    finally:
        con.close()
    assert {"cache_write_tokens", "could_not_answer", "page_json", "clamps", "flags"} <= cols


def test_immediate_commits(tmp_path):
    store = Store(tmp_path / "chat.sqlite3")
    store.init()
    with store.immediate() as con:
        con.execute("INSERT INTO kv VALUES ('a', '1')")
    con = store.connect()
    try:
        assert con.execute("SELECT value FROM kv WHERE key='a'").fetchone()[0] == "1"
    finally:
        con.close()


def test_immediate_rolls_back_on_error(tmp_path):
    store = Store(tmp_path / "chat.sqlite3")
    store.init()
    with pytest.raises(RuntimeError), store.immediate() as con:
        con.execute("INSERT INTO kv VALUES ('a', '1')")
        raise RuntimeError("boom")
    con = store.connect()
    try:
        assert con.execute("SELECT COUNT(*) FROM kv").fetchone()[0] == 0
    finally:
        con.close()


def test_sqlite_error_becomes_store_error(tmp_path):
    store = Store(tmp_path / "chat.sqlite3")
    store.init()
    with store.immediate() as con:
        con.execute("INSERT INTO kv VALUES ('a', '1')")
    with pytest.raises(StoreError) as exc, store.immediate() as con:
        con.execute("INSERT INTO kv VALUES ('a', '2')")
    assert isinstance(exc.value.__cause__, sqlite3.Error)
    con = store.connect()
    try:
        assert con.execute("SELECT value FROM kv").fetchone()[0] == "1"
    finally:
        con.close()


def test_connect_failure_becomes_store_error(tmp_path, monkeypatch):
    store = Store(tmp_path / "chat.sqlite3")
    store.init()

    def broken(*a, **k):
        raise sqlite3.OperationalError("disk I/O error")

    monkeypatch.setattr(sqlite3, "connect", broken)
    with pytest.raises(StoreError), store.immediate():
        pass


def test_usage_is_frozen():
    u = Usage(input=1, cache_write=2, cache_read=3, output=4)
    assert (u.input, u.cache_write, u.cache_read, u.output) == (1, 2, 3, 4)
    with pytest.raises(AttributeError):
        u.input = 5  # type: ignore[misc]


def test_create_app_opens_the_store(chat_env):
    from fastapi.testclient import TestClient

    from app.config import ChatSettings
    from app.main import create_app

    app = create_app(ChatSettings())
    with TestClient(app):
        assert (chat_env / "chat.sqlite3").exists()
        assert app.docs_url is None and app.openapi_url is None
