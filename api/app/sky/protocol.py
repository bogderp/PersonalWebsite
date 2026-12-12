"""Wire format of /api/sky/ws; mirrors web/src/particles/sky-protocol.ts."""

import json
import math
from typing import Literal

SKY_V = 1
TICK_HZ = 10
MAX_PILOTS = 4
MAX_PEERS = MAX_PILOTS - 1
STALE_S = 2.0
IDLE_S = 45.0
MAX_MSG_BYTES = 256
BOUNDS_E = (-2000.0, 3200.0)
BOUNDS_N = (-3600.0, 2400.0)
CEILING_M = 650.0
ANGLE_LIMIT = 60.0
SKY_CRASH_R = 20.0
DOWN_S = 2.5
EDGES = ("n", "e", "s", "w")

CLOSE_FULL = 4001
CLOSE_IP_CAP = 4002
CLOSE_ABUSE = 4003
CLOSE_ORIGIN = 4004

Pose = tuple[float, float, float, float, float, float]
Peer = tuple[int, float, float, float, float, float, float]


def _num(x: object) -> float | None:
    # bool is an int subclass; json.loads also yields NaN/Infinity.
    if isinstance(x, bool) or not isinstance(x, int | float) or not math.isfinite(x):
        return None
    return float(x)


def clamp_pose(vals: object) -> Pose | None:
    if not isinstance(vals, list | tuple) or len(vals) != 6:
        return None
    nums = [_num(v) for v in vals]
    if any(n is None for n in nums):
        return None
    e, n, h, hdg, bank, tilt = (float(v) for v in nums if v is not None)
    hdg = (hdg + 180.0) % 360.0 - 180.0
    return (
        min(max(e, BOUNDS_E[0]), BOUNDS_E[1]),
        min(max(n, BOUNDS_N[0]), BOUNDS_N[1]),
        min(max(h, 0.0), CEILING_M),
        hdg,
        min(max(bank, -ANGLE_LIMIT), ANGLE_LIMIT),
        min(max(tilt, -ANGLE_LIMIT), ANGLE_LIMIT),
    )


def parse_client(raw: str | bytes) -> Pose | Literal["land", "ping"] | None:
    if len(raw) > MAX_MSG_BYTES:
        return None
    try:
        msg = json.loads(raw)
    except ValueError:
        return None
    if not isinstance(msg, dict):
        return None
    t = msg.get("t")
    if t in ("land", "ping"):
        return t
    if t == "pose":
        return clamp_pose(msg.get("p"))
    return None


def encode_hi(cid: int) -> str:
    return json.dumps({"t": "hi", "v": SKY_V, "id": cid, "hz": TICK_HZ}, separators=(",", ":"))


def encode_snap(ts_ms: int, g: int, role: str, peers: list[Peer]) -> str:
    msg = {
        "t": "snap",
        "ts": ts_ms,
        "g": g,
        "role": role,
        "peers": [[p[0], *(round(v, 1) for v in p[1:])] for p in peers],
    }
    return json.dumps(msg, separators=(",", ":"))


def encode_crash(
    ts_ms: int,
    ids: tuple[int, int],
    at: tuple[float, float, float],
    edge: tuple[str, str],
) -> str:
    msg = {
        "t": "crash",
        "ts": ts_ms,
        "ids": list(ids),
        "at": [round(v, 1) for v in at],
        "edge": list(edge),
    }
    return json.dumps(msg, separators=(",", ":"))


class Bucket:
    """Token bucket; take() is False when dry."""

    def __init__(self, burst: float = 20.0, refill: float = 15.0) -> None:
        self.burst, self.refill = burst, refill
        self.tokens, self.at = burst, None

    def take(self, now: float) -> bool:
        if self.at is not None:
            self.tokens = min(self.burst, self.tokens + (now - self.at) * self.refill)
        self.at = now
        if self.tokens < 1.0:
            return False
        self.tokens -= 1.0
        return True
