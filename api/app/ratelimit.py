import sqlite3
import time
from datetime import UTC, datetime
from pathlib import Path

HOUR = 3600
PER_IP_PER_HOUR = 3


class RateLimiter:
    def __init__(self, db: Path, daily_cap: int) -> None:
        self._db = db
        self._daily_cap = daily_cap
        db.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as con:
            con.execute("PRAGMA journal_mode=WAL")
            con.execute("CREATE TABLE IF NOT EXISTS hits (ts INTEGER NOT NULL, ip TEXT NOT NULL)")

    def _connect(self) -> sqlite3.Connection:
        # isolation_level=None: transactions are explicit so the check and insert are atomic.
        return sqlite3.connect(self._db, timeout=5, isolation_level=None)

    def allow(self, ip: str) -> bool:
        """Records the attempt and returns True when it is within both limits."""
        now = int(time.time())
        day_start = int(datetime.now(UTC).replace(hour=0, minute=0, second=0).timestamp())
        con = self._connect()
        try:
            con.execute("BEGIN IMMEDIATE")
            hour_n = con.execute(
                "SELECT COUNT(*) FROM hits WHERE ip = ? AND ts > ?", (ip, now - HOUR)
            ).fetchone()[0]
            day_n = con.execute("SELECT COUNT(*) FROM hits WHERE ts >= ?", (day_start,)).fetchone()[
                0
            ]
            ok = hour_n < PER_IP_PER_HOUR and day_n < self._daily_cap
            if ok:
                con.execute("INSERT INTO hits (ts, ip) VALUES (?, ?)", (now, ip))
            con.execute("DELETE FROM hits WHERE ts < ?", (min(day_start, now - HOUR),))
            con.execute("COMMIT")
            return ok
        finally:
            con.close()
