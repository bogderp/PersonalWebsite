import asyncio
import time

from app.config import Settings
from app.sky.lobby import Lobby
from app.sky.protocol import TICK_HZ, encode_snap


class Outbox:
    """Latest-value slot: a slow client skips snapshots instead of queueing them."""

    def __init__(self) -> None:
        self._msg: str | None = None
        self._event = asyncio.Event()

    def put(self, msg: str) -> None:
        self._msg = msg
        self._event.set()

    async def get(self) -> str:
        await self._event.wait()
        self._event.clear()
        msg, self._msg = self._msg, None
        return msg or ""


class Hub:
    """Owns the Lobby and the fan-out; in-memory groups rely on uvicorn --workers 1."""

    def __init__(self, settings: Settings) -> None:
        self.lobby = Lobby(settings.sky_max_conn, settings.sky_per_ip)
        self.outboxes: dict[int, Outbox] = {}
        self._busy = asyncio.Event()

    @staticmethod
    def now() -> float:
        return time.monotonic()

    def attach(self, cid: int) -> Outbox:
        box = self.outboxes[cid] = Outbox()
        self._busy.set()
        return box

    def detach(self, cid: int) -> None:
        self.outboxes.pop(cid, None)
        self.lobby.leave(cid)

    def step(self, now: float) -> None:
        ts = int(now * 1000)
        for cid, snap in self.lobby.tick(now).items():
            box = self.outboxes.get(cid)
            if box:
                box.put(encode_snap(ts, snap.g, snap.role, snap.peers))

    async def run(self) -> None:
        period = 1.0 / TICK_HZ
        nxt = self.now()
        while True:
            if not self.outboxes:
                self._busy.clear()
                await self._busy.wait()
                nxt = self.now()
            self.step(self.now())
            nxt += period
            await asyncio.sleep(max(0.0, nxt - self.now()))
