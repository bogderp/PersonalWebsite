import asyncio
import time
from collections import deque

from app.config import Settings
from app.sky.lobby import Lobby
from app.sky.protocol import TICK_HZ, encode_crash, encode_snap


class Outbox:
    """Latest-value slot for snaps; crash events are queued so a snap never hides them."""

    def __init__(self) -> None:
        self._msg: str | None = None
        self._events: deque[str] = deque(maxlen=8)
        self._event = asyncio.Event()

    def put(self, msg: str) -> None:
        self._msg = msg
        self._event.set()

    def push(self, msg: str) -> None:
        self._events.append(msg)
        self._event.set()

    async def get(self) -> str:
        await self._event.wait()
        if self._events:
            return self._events.popleft()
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
        snaps = self.lobby.tick(now)
        for crash in self.lobby.drain_crashes():
            msg = encode_crash(ts, crash.ids, crash.at, crash.edge)
            for cid, snap in snaps.items():
                if snap.g == crash.gid and (box := self.outboxes.get(cid)):
                    box.push(msg)
        for cid, snap in snaps.items():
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
