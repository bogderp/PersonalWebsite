"""Pilot groups and snapshots; pure and synchronous, time is passed in.

State is in-memory, so the API must run a single worker.
"""

import math
import random
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Literal

from app.sky.protocol import (
    CLOSE_FULL,
    CLOSE_IP_CAP,
    DOWN_S,
    EDGES,
    MAX_PEERS,
    MAX_PILOTS,
    SKY_CRASH_R,
    STALE_S,
    Peer,
    Pose,
)

Groups = Mapping[int, Sequence[int]]


class Refused(Exception):
    def __init__(self, code: int) -> None:
        super().__init__(code)
        self.code = code


@dataclass(frozen=True)
class Snapshot:
    g: int
    role: Literal["view", "pilot"]
    peers: list[Peer]


def watch_open(groups: Groups, max_pilots: int = MAX_PILOTS) -> int | None:
    """Fullest group that still has a free seat, lowest gid on ties."""
    best: int | None = None
    for gid in sorted(groups):
        n = len(groups[gid])
        if n < max_pilots and (best is None or n > len(groups[best])):
            best = gid
    return best


def watch_busiest(groups: Groups, max_pilots: int = MAX_PILOTS) -> int | None:
    """Option (a): the group with most pilots, full or not."""
    best: int | None = None
    for gid in sorted(groups):
        if best is None or len(groups[gid]) > len(groups[best]):
            best = gid
    return best


WATCH = watch_open  # owner option (b); watch_busiest is (a), needs a 3rd shader copy


@dataclass(frozen=True)
class Crash:
    gid: int
    ids: tuple[int, int]
    at: tuple[float, float, float]
    edge: tuple[str, str]


def _closest(a0: Pose, a1: Pose, b0: Pose, b1: Pose) -> tuple[float, float]:
    """Min distance and its time in [0,1] for two craft moving linearly in lockstep."""
    d0 = [a0[i] - b0[i] for i in range(3)]
    dv = [(a1[i] - b1[i]) - d0[i] for i in range(3)]
    vv = sum(v * v for v in dv)
    t = 0.0 if vv == 0 else min(max(-sum(d0[i] * dv[i] for i in range(3)) / vv, 0.0), 1.0)
    return math.dist([d0[i] + t * dv[i] for i in range(3)], (0, 0, 0)), t


@dataclass
class _Conn:
    ip: str
    pose: Pose | None = None
    prev: Pose | None = None
    down_until: float = 0.0
    seen: float = 0.0
    gid: int | None = None


class Lobby:
    def __init__(
        self,
        max_conn: int,
        per_ip: int,
        max_pilots: int = MAX_PILOTS,
        rng: random.Random | None = None,
    ) -> None:
        self.rng = rng or random.Random()
        self._crashes: list[Crash] = []
        self.max_conn, self.per_ip, self.max_pilots = max_conn, per_ip, max_pilots
        self._conns: dict[int, _Conn] = {}
        self._groups: dict[int, list[int]] = {}
        self._next_id = 1
        self._next_gid = 1
        self._watched: int | None = None

    def admit(self, ip: str) -> int:
        if len(self._conns) >= self.max_conn:
            raise Refused(CLOSE_FULL)
        if sum(c.ip == ip for c in self._conns.values()) >= self.per_ip:
            raise Refused(CLOSE_IP_CAP)
        cid = self._next_id
        self._next_id += 1
        self._conns[cid] = _Conn(ip)
        return cid

    def leave(self, cid: int) -> None:
        self._unseat(cid)
        self._conns.pop(cid, None)

    def pose(self, cid: int, p: Pose, now: float) -> None:
        c = self._conns.get(cid)
        if c is None or now < c.down_until:
            return
        if c.down_until:
            c.down_until, c.prev = 0.0, None
        if c.gid is None:
            gid = WATCH(self._groups, self.max_pilots)
            if gid is None:
                gid = self._new_group()
            self._groups[gid].append(cid)
            c.gid = gid
        c.pose, c.seen = p, now

    def land(self, cid: int) -> None:
        self._unseat(cid)

    def group_of(self, cid: int) -> int | None:
        c = self._conns.get(cid)
        return c.gid if c else None

    def tick(self, now: float) -> dict[int, Snapshot]:
        for cid, c in list(self._conns.items()):
            if c.gid is not None and now - max(c.seen, c.down_until) >= STALE_S:
                self._unseat(cid)
        self._collide(now)
        watch = WATCH(self._groups, self.max_pilots)
        if watch is None:
            watch = self._new_group()
        self._watched = watch
        for gid in [g for g, m in self._groups.items() if not m and g != watch]:
            del self._groups[gid]
        out: dict[int, Snapshot] = {}
        for cid, c in self._conns.items():
            gid = c.gid if c.gid is not None else watch
            role: Literal["view", "pilot"] = "pilot" if c.gid is not None else "view"
            peers = [
                self._peer(o)
                for o in self._groups[gid]
                if o != cid and now >= self._conns[o].down_until
            ]
            out[cid] = Snapshot(gid, role, [p for p in peers if p][:MAX_PEERS])
        return out

    def drain_crashes(self) -> list[Crash]:
        out, self._crashes = self._crashes, []
        return out

    def _collide(self, now: float) -> None:
        for gid, members in self._groups.items():
            live = [m for m in members if self._conns[m].pose and now >= self._conns[m].down_until]
            for i, a in enumerate(live):
                for b in live[i + 1 :]:
                    ca, cb = self._conns[a], self._conns[b]
                    if now < ca.down_until or now < cb.down_until:
                        continue
                    pa, pb = ca.pose, cb.pose
                    assert pa and pb
                    dist, t = _closest(ca.prev or pa, pa, cb.prev or pb, pb)
                    if dist >= SKY_CRASH_R:
                        continue
                    ma, mb = ca.prev or pa, cb.prev or pb
                    at = tuple(
                        (ma[k] + t * (pa[k] - ma[k]) + mb[k] + t * (pb[k] - mb[k])) / 2
                        for k in range(3)
                    )
                    ea, eb = self.rng.sample(EDGES, 2)
                    ca.down_until = cb.down_until = now + DOWN_S
                    ca.pose = cb.pose = ca.prev = cb.prev = None
                    self._crashes.append(Crash(gid, (a, b), at, (ea, eb)))  # type: ignore[arg-type]
            for m in live:
                self._conns[m].prev = self._conns[m].pose

    def _peer(self, cid: int) -> Peer | None:
        pose = self._conns[cid].pose
        return (cid, *pose) if pose else None

    def _new_group(self) -> int:
        gid = self._next_gid
        self._next_gid += 1
        self._groups[gid] = []
        return gid

    def _unseat(self, cid: int) -> None:
        c = self._conns.get(cid)
        if c is None or c.gid is None:
            return
        members = self._groups.get(c.gid)
        if members and cid in members:
            members.remove(cid)
        c.gid = c.pose = None
