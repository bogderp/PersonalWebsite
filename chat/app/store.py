import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY, visitor TEXT NOT NULL, created_at INTEGER NOT NULL,
    last_at INTEGER NOT NULL, user_turns INTEGER NOT NULL DEFAULT 0,
    terms_version INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
    conversation_id TEXT NOT NULL, idx INTEGER NOT NULL, role TEXT NOT NULL,
    content TEXT NOT NULL, PRIMARY KEY (conversation_id, idx)
);
CREATE TABLE IF NOT EXISTS counters (
    key TEXT NOT NULL, window TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (key, window)
);
CREATE TABLE IF NOT EXISTS ledger (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, day TEXT NOT NULL, month TEXT NOT NULL,
    reserved_micro INTEGER NOT NULL, settled_micro INTEGER, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ledger_day ON ledger (day);
CREATE INDEX IF NOT EXISTS ledger_month ON ledger (month);
CREATE TABLE IF NOT EXISTS challenges (
    id TEXT PRIMARY KEY, nonce TEXT NOT NULL, bits INTEGER NOT NULL,
    expires_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS turns (
    id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, turn_index INTEGER NOT NULL,
    ts INTEGER NOT NULL, visitor TEXT NOT NULL, question TEXT NOT NULL, answer TEXT,
    model TEXT, input_tokens INTEGER, cache_write_tokens INTEGER, cache_read_tokens INTEGER,
    output_tokens INTEGER, cost_micro INTEGER, latency_ms INTEGER, outcome TEXT,
    limit_name TEXT, refusal INTEGER, flags TEXT, could_not_answer INTEGER,
    page_kind TEXT, component_types TEXT, title TEXT, page_json TEXT,
    validation_json TEXT, caption_rejections INTEGER, clamps INTEGER
);
CREATE INDEX IF NOT EXISTS turns_ts ON turns (ts);
"""


class StoreError(Exception):
    pass


class Store:
    def __init__(self, path: Path) -> None:
        self.path = path

    def init(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        try:
            con = self.connect()
            try:
                con.execute("PRAGMA journal_mode=WAL")
                con.executescript(SCHEMA)
            finally:
                con.close()
        except sqlite3.Error as e:
            raise StoreError(str(e)) from e

    def connect(self) -> sqlite3.Connection:
        # isolation_level=None: transactions are explicit so check-and-write is atomic.
        return sqlite3.connect(self.path, timeout=5, isolation_level=None)

    @contextmanager
    def immediate(self) -> Iterator[sqlite3.Connection]:
        try:
            con = self.connect()
        except sqlite3.Error as e:
            raise StoreError(str(e)) from e
        try:
            try:
                con.execute("BEGIN IMMEDIATE")
                yield con
                con.execute("COMMIT")
            except sqlite3.Error as e:
                self._rollback(con)
                raise StoreError(str(e)) from e
            except BaseException:
                self._rollback(con)
                raise
        finally:
            con.close()

    @staticmethod
    def _rollback(con: sqlite3.Connection) -> None:
        try:
            con.execute("ROLLBACK")
        except sqlite3.Error:
            pass
