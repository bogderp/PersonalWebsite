from datetime import datetime, timedelta

import pytest
from pydantic import ValidationError


def test_status_shape(client):
    r = client.get("/api/status")
    assert r.status_code == 200
    assert set(r.json()) == {"status", "version", "env", "started_at", "uptime_seconds"}
    assert r.json()["status"] == "ok"
    assert r.headers["cache-control"] == "no-store"


def test_status_reports_env_and_sha(monkeypatch, make_client):
    monkeypatch.setenv("SITE_ENV", "dev")
    monkeypatch.setenv("GIT_SHA", "abc1234")
    body = make_client().get("/api/status").json()
    assert (body["env"], body["version"]) == ("dev", "abc1234")


def test_uptime_advances(client, freezer):
    first = client.get("/api/status").json()["uptime_seconds"]
    freezer.tick(5)
    assert client.get("/api/status").json()["uptime_seconds"] == first + 5


def test_started_at_is_utc_iso(client):
    started = client.get("/api/status").json()["started_at"]
    assert datetime.fromisoformat(started).utcoffset() == timedelta(0)


def test_unknown_site_env_fails_startup(monkeypatch, make_client):
    monkeypatch.setenv("SITE_ENV", "staging")
    with pytest.raises(ValidationError):
        make_client()


def test_docs_served_under_api_prefix(client):
    assert client.get("/api/docs").status_code == 200
    assert client.get("/docs").status_code == 404
