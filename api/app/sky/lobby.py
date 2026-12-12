"""Pilot groups and snapshots; pure and synchronous, time is passed in.

State is in-memory, so the API must run a single worker.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Literal

from app.sky.protocol import (
    CLOSE_FULL,
    CLOSE_IP_CAP,
    MAX_PEERS,
    MAX_PILOTS,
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


@dataclass
class _Conn:
    ip: str
    pose: Pose | None = None
    seen: float = 0.0
    gid: int | None = None


class Lobby:
    def __init__(self, max_conn: int, per_ip: int, max_pilots: int = MAX_PILOTS) -> None:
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
        if c is None:
            return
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
            if c.gid is not None and now - c.seen >= STALE_S:
                self._unseat(cid)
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
            peers = [self._peer(o) for o in self._groups[gid] if o != cid]
            out[cid] = Snapshot(gid, role, [p for p in peers if p][:MAX_PEERS])
        return out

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
