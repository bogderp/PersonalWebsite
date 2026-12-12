import json
from contextlib import ExitStack

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import create_app

POSE = json.dumps({"t": "pose", "p": [10, 20, 100, 90, 5, 0]})


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("SKY_PER_IP", "6")
    with TestClient(create_app()) as c:
        yield c


def snap(ws, until=lambda m: True, limit=60):
    for _ in range(limit):
        m = json.loads(ws.receive_text())
        if m["t"] == "snap" and until(m):
            return m
    raise AssertionError("no matching snap")


def test_probe(client):
    r = client.get("/api/sky")
    assert r.json() == {"v": 1, "open": True}
    assert r.headers["cache-control"] == "no-store"


def test_hi_and_peers_see_each_other_not_self(client):
    with client.websocket_connect("/api/sky/ws") as a, client.websocket_connect("/api/sky/ws") as b:
        hi = json.loads(a.receive_text())
        assert hi == {"t": "hi", "v": 1, "id": hi["id"], "hz": 10}
        bid = json.loads(b.receive_text())["id"]
        a.send_text(POSE)
        b.send_text(json.dumps({"t": "pose", "p": [900, 20, 100, 90, 5, 0]}))
        mb = snap(b, lambda m: m["role"] == "pilot" and m["peers"])
        ma = snap(a, lambda m: m["role"] == "pilot" and m["peers"])
        assert [p[0] for p in mb["peers"]] == [hi["id"]]
        assert mb["peers"][0][1:] == [10.0, 20.0, 100.0, 90.0, 5.0, 0.0]
        assert [p[0] for p in ma["peers"]] == [bid]


def test_viewer_sees_pilot(client):
    with client.websocket_connect("/api/sky/ws") as a, client.websocket_connect("/api/sky/ws") as v:
        a.send_text(POSE)
        m = snap(v, lambda m: m["peers"])
        assert m["role"] == "view"
        assert len(m["peers"]) <= 2


def test_nan_pose_is_not_accepted(client):
    with client.websocket_connect("/api/sky/ws") as a, client.websocket_connect("/api/sky/ws") as v:
        a.send_text('{"t":"pose","p":[NaN,0,0,0,0,0]}')
        for _ in range(5):
            assert snap(v)["peers"] == []


def test_origin_checked_when_public_host_set(monkeypatch):
    monkeypatch.setenv("PUBLIC_HOST", "site.test")
    with TestClient(create_app()) as c:
        with c.websocket_connect("/api/sky/ws", headers={"origin": "https://evil.test"}) as ws:
            with pytest.raises(WebSocketDisconnect) as e:
                ws.receive_text()
            assert e.value.code == 4004
        with c.websocket_connect("/api/sky/ws", headers={"origin": "https://site.test"}) as ws:
            assert json.loads(ws.receive_text())["t"] == "hi"


def test_seventh_connection_from_one_ip_refused(client):
    with ExitStack() as stack:
        for _ in range(6):
            ws = stack.enter_context(client.websocket_connect("/api/sky/ws"))
            assert json.loads(ws.receive_text())["t"] == "hi"
        with client.websocket_connect("/api/sky/ws") as ws:
            with pytest.raises(WebSocketDisconnect) as e:
                ws.receive_text()
            assert e.value.code == 4002


def test_oversize_message_closes_4003(client):
    with client.websocket_connect("/api/sky/ws") as ws:
        ws.send_text("x" * 300)
        with pytest.raises(WebSocketDisconnect) as e:
            for _ in range(30):
                ws.receive_text()
        assert e.value.code == 4003


def test_disabled_closes_4001(monkeypatch):
    monkeypatch.setenv("SKY_ENABLED", "false")
    with TestClient(create_app()) as c:
        assert c.get("/api/sky").json()["open"] is False
        with c.websocket_connect("/api/sky/ws") as ws:
            with pytest.raises(WebSocketDisconnect) as e:
                ws.receive_text()
            assert e.value.code == 4001
