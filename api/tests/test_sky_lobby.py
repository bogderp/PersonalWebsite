import math

import pytest

from app.sky import lobby as lobby_mod
from app.sky.lobby import Lobby, Refused, watch_busiest, watch_open
from app.sky.protocol import MAX_MSG_BYTES, clamp_pose, parse_client

P = (0.0, 0.0, 100.0, 0.0, 0.0, 0.0)


def make(max_conn=200, per_ip=200) -> Lobby:
    return Lobby(max_conn, per_ip)


def fly(lb: Lobby, n: int, now: float = 0.0) -> list[int]:
    ids = [lb.admit(f"10.0.0.{i}") for i in range(n)]
    for k, i in enumerate(ids):
        lb.pose(i, (k * 1000.0, *P[1:]), now)
    return ids


def test_first_four_share_a_group_and_fifth_opens_another():
    lb = make()
    ids = fly(lb, 5)
    gs = [lb.group_of(i) for i in ids]
    assert gs[0] == gs[1] == gs[2] == gs[3] != gs[4]


def test_new_pilot_joins_fullest_open_group():
    lb = make()
    *_, e0 = fly(lb, 5)  # g1 full, g2 has e0
    e = lb.admit("9.9.9.9")
    lb.pose(e, P, 0.0)
    assert lb.group_of(e) == lb.group_of(e0)


def test_watch_open_prefers_fullest_then_lowest_gid():
    assert watch_open({1: [1], 2: [2, 3], 3: [4, 5]}) == 2
    assert watch_open({1: [1, 2, 3, 4], 2: [5]}) == 2
    assert watch_open({1: [1, 2, 3, 4]}) is None
    assert watch_busiest({1: [1], 2: [2, 3, 4]}) == 2


def test_viewer_watches_open_group_and_joining_seats_there():
    lb = make()
    fly(lb, 1)
    v = lb.admit("2.2.2.2")
    snap = lb.tick(0.1)[v]
    assert snap.role == "view"
    assert len(snap.peers) == 1
    lb.pose(v, P, 0.1)
    assert lb.group_of(v) == snap.g


def test_viewer_flips_when_group_fills_and_pilots_never_move():
    lb = make()
    v = lb.admit("2.2.2.2")
    ids = fly(lb, 3)
    g1 = lb.tick(0.1)[v].g
    assert g1 == lb.group_of(ids[0])
    c = lb.admit("3.3.3.3")
    lb.pose(c, P, 0.1)
    snaps = lb.tick(0.2)
    assert snaps[v].g != g1
    assert snaps[v].peers == []
    assert [lb.group_of(i) for i in ids] == [g1] * 3


def test_self_excluded_pilot_sees_three_peers_in_a_full_group():
    lb = make()
    a, b, c, d = fly(lb, 4)
    snaps = lb.tick(0.1)
    assert {p[0] for p in snaps[a].peers} == {b, c, d}
    assert all(p[0] != a for p in snaps[a].peers)


def test_viewer_sees_three_peers_in_a_group_with_a_free_seat():
    lb = make()
    fly(lb, 3)
    v = lb.admit("2.2.2.2")
    assert len(lb.tick(0.1)[v].peers) == 3


def test_land_returns_to_viewer_and_vanishes_from_peers():
    lb = make()
    a, b = fly(lb, 2)
    lb.land(b)
    snaps = lb.tick(0.1)
    assert snaps[b].role == "view"
    assert snaps[a].peers == []


def test_stale_pilot_dropped_at_two_seconds_not_before():
    lb = make()
    a, b = fly(lb, 2)
    lb.pose(a, (0.0, *P[1:]), 1.5)
    assert len(lb.tick(1.9)[a].peers) == 1
    assert lb.tick(2.0)[a].peers == []


def test_empty_group_deleted_unless_watched():
    lb = make()
    *abcd, e = fly(lb, 5)
    lb.leave(e)
    lb.tick(0.1)
    assert len(lb._groups) == 2  # g2 empty is the watched open group
    for i in abcd:
        lb.leave(i)
    lb.tick(0.2)
    assert len(lb._groups) == 1


def test_ids_and_gids_never_reused():
    lb = make()
    a = lb.admit("1.1.1.1")
    lb.leave(a)
    assert lb.admit("1.1.1.1") != a


def test_caps_and_leave_frees():
    lb = make(max_conn=3, per_ip=2)
    x = lb.admit("1.1.1.1")
    lb.admit("1.1.1.1")
    with pytest.raises(Refused) as e:
        lb.admit("1.1.1.1")
    assert e.value.code == 4002
    lb.admit("2.2.2.2")
    with pytest.raises(Refused) as e:
        lb.admit("3.3.3.3")
    assert e.value.code == 4001
    lb.leave(x)
    lb.admit("1.1.1.1")


def test_switch_constant_is_option_b():
    assert lobby_mod.WATCH is watch_open


@pytest.mark.parametrize(
    "vals",
    [
        [float("nan")] + [0] * 5,
        [0, 0, float("inf"), 0, 0, 0],
        ["1", 0, 0, 0, 0, 0],
        [True, 0, 0, 0, 0, 0],
        [None, 0, 0, 0, 0, 0],
        [0] * 5,
        [0] * 7,
        "abcdef",
        None,
    ],
)
def test_clamp_pose_rejects_bad_input(vals):
    assert clamp_pose(vals) is None


def test_clamp_pose_clamps_and_wraps():
    e, n, h, hdg, bank, tilt = clamp_pose([9999, -9999, 9999, 190, 99, -99])
    assert (e, n, h) == (3200.0, -3600.0, 650.0)
    assert math.isclose(hdg, -170.0)
    assert (bank, tilt) == (60.0, -60.0)
    assert clamp_pose([0, 0, -5, 180, 0, 0])[2:4] == (0.0, -180.0)


def test_parse_client():
    assert parse_client('{"t":"land"}') == "land"
    assert parse_client('{"t":"ping"}') == "ping"
    assert parse_client('{"t":"pose","p":[1,2,3,4,5,6]}') == (1, 2, 3, 4, 5, 6)
    assert parse_client('{"t":"pose","p":[NaN,2,3,4,5,6]}') is None
    assert parse_client('{"t":"nope"}') is None
    assert parse_client("[1]") is None
    assert parse_client("{") is None
    assert parse_client('{"t":"ping","x":"' + "a" * MAX_MSG_BYTES + '"}') is None
