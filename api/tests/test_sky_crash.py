import asyncio
import json
import random

from app.config import Settings
from app.sky.hub import Hub
from app.sky.lobby import Lobby
from app.sky.protocol import DOWN_S, SKY_CRASH_R, encode_crash


def pose(e, n=0.0, h=100.0):
    return (float(e), float(n), float(h), 0.0, 0.0, 0.0)


def make(seed=1) -> Lobby:
    return Lobby(200, 200, rng=random.Random(seed))


def pair(lb: Lobby, a_at, b_at, now=0.0):
    a, b = lb.admit("1.1.1.1"), lb.admit("1.1.1.2")
    lb.pose(a, a_at, now)
    lb.pose(b, b_at, now)
    lb.tick(now)
    return a, b


def test_swept_tunnel_at_250ms_crashes():
    lb = make()
    a, b = pair(lb, pose(-25), pose(25, 8))
    lb.pose(a, pose(25), 0.1)
    lb.pose(b, pose(-25, 8), 0.1)
    lb.tick(0.1)
    (c,) = lb.drain_crashes()
    assert set(c.ids) == {a, b}
    assert c.at[1] == 4.0


def test_four_pilots_one_pair_collides_others_unaffected():
    lb = make()
    a, b, c, d = (lb.admit(f"1.1.1.{i}") for i in range(4))
    for cid, e in ((a, -5), (b, 5), (c, 1000), (d, -1000)):
        lb.pose(cid, pose(e), 0.0)
    lb.tick(0.0)
    assert len({lb.group_of(i) for i in (a, b, c, d)}) == 1
    (cr,) = lb.drain_crashes()
    assert set(cr.ids) == {a, b}
    snap = lb.tick(0.1)
    assert {p[0] for p in snap[c].peers} == {d}
    lb.pose(c, pose(1000, 1), 0.1)
    lb.pose(d, pose(-1000, 1), 0.1)
    lb.tick(0.1)
    assert lb.drain_crashes() == []


def test_head_on_crashes_and_edges_differ():
    for seed in range(20):
        lb = make(seed)
        a, b = pair(lb, pose(-30), pose(30))
        lb.pose(a, pose(-5), 0.1)
        lb.pose(b, pose(5), 0.1)
        lb.tick(0.1)
        (c,) = lb.drain_crashes()
        assert c.edge[0] != c.edge[1]
        assert lb.drain_crashes() == []


def test_near_miss_21m_does_not_crash_but_19m_does():
    for off, crashes in ((SKY_CRASH_R + 1, False), (SKY_CRASH_R - 1, True)):
        lb = make()
        a, b = pair(lb, pose(-25), pose(25, off))
        lb.pose(a, pose(25), 0.1)
        lb.pose(b, pose(-25, off), 0.1)
        lb.tick(0.1)
        assert bool(lb.drain_crashes()) is crashes


def test_down_pilots_leave_snapshots_keep_seat_and_cannot_recrash():
    lb = make()
    a, b = pair(lb, pose(0), pose(10))
    c = lb.admit("1.1.1.3")
    lb.pose(c, pose(1000), 0.0)
    lb.tick(0.05)
    assert len(lb.drain_crashes()) == 1
    g = lb.group_of(a)
    for t in (0.5, 1.0, 2.0, 2.4):
        lb.pose(a, pose(0), t)
        lb.pose(b, pose(10), t)
        snaps = lb.tick(t)
        assert [p[0] for p in snaps[c].peers] == []
        assert lb.group_of(a) == lb.group_of(b) == g
    assert lb.drain_crashes() == []


def test_resume_after_down_without_swept_check_across_teleport():
    lb = make()
    a, b = pair(lb, pose(0), pose(10))
    lb.tick(0.05)
    lb.drain_crashes()
    t = 0.05 + DOWN_S
    lb.pose(b, pose(5000), t)
    lb.pose(a, pose(-5000), t)
    snaps = lb.tick(t)
    assert [p[0] for p in snaps[a].peers] == [b]
    assert lb.drain_crashes() == []
    lb.pose(a, pose(-4990), t + 0.1)
    lb.tick(t + 0.1)
    assert lb.drain_crashes() == []


def test_no_crash_across_groups():
    lb = make()
    ids = [lb.admit(f"2.2.2.{i}") for i in range(5)]
    for i, cid in enumerate(ids[:4]):
        lb.pose(cid, pose(i * 1000), 0.0)
    lb.pose(ids[4], pose(0), 0.0)
    assert lb.group_of(ids[4]) != lb.group_of(ids[0])
    lb.tick(0.0)
    assert lb.drain_crashes() == []


def test_hub_sends_crash_to_pilots_and_viewers_and_it_survives_a_snap():
    async def go():
        hub = Hub(Settings())
        lb = hub.lobby
        a, b, v = (lb.admit(f"3.3.3.{i}") for i in range(3))
        boxes = {c: hub.attach(c) for c in (a, b, v)}
        lb.pose(a, pose(-25), 0.0)
        lb.pose(b, pose(25, 8), 0.0)
        hub.step(0.0)
        for box in boxes.values():
            await box.get()
        lb.pose(a, pose(25), 0.1)
        lb.pose(b, pose(-25, 8), 0.1)
        hub.step(0.1)
        hub.step(0.2)
        for c, box in boxes.items():
            first = json.loads(await asyncio.wait_for(box.get(), 1))
            assert first["t"] == "crash", c
            assert sorted(first["ids"]) == sorted([a, b])
            assert first["edge"][0] != first["edge"][1]
            assert json.loads(await asyncio.wait_for(box.get(), 1))["t"] == "snap"

    asyncio.run(go())


def test_encode_crash_shape():
    m = json.loads(encode_crash(5, (1, 2), (1.234, 2.0, 3.0), ("n", "s")))
    assert m == {"t": "crash", "ts": 5, "ids": [1, 2], "at": [1.2, 2.0, 3.0], "edge": ["n", "s"]}


def test_first_pilot_back_does_not_hit_the_other_pilots_stale_crash_pose():
    lb = make()
    a, b = pair(lb, pose(0), pose(10))
    lb.tick(0.05)
    lb.drain_crashes()
    t = 0.05 + DOWN_S
    lb.pose(a, pose(0), t)
    lb.tick(t)
    assert lb.drain_crashes() == []
