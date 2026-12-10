import pytest

from app.contact import client_ip
from app.main import create_app
from tests.conftest import OWNER

JSON = {"Accept": "application/json"}
GOOD = {
    "name": "Ada Example",
    "email": "ada@example.com",
    "message": "Hello, I would like to talk about a project.",
}


def post_json(client, headers=None, **over):
    return client.post("/api/contact", json={**GOOD, **over}, headers={**JSON, **(headers or {})})


def post_form(client, **over):
    return client.post("/api/contact", data={**GOOD, **over}, follow_redirects=False)


def test_json_send_mails_once_with_reply_to(client, mailer):
    r = post_json(client)
    assert (r.status_code, r.json()) == (200, {"status": "sent"})
    assert len(mailer.sent) == 1
    sent = mailer.sent[0]
    assert sent["reply_to"] == "ada@example.com"
    assert sent["subject"] == "Site message from Ada Example"
    assert "Ada Example" in sent["body"]
    assert GOOD["message"] in sent["body"]


def test_form_post_redirects_303_to_sent(client, mailer):
    r = post_form(client, **{"return": "/"})
    assert (r.status_code, r.headers["location"]) == (303, "/#contact-sent")
    assert len(mailer.sent) == 1


def test_form_return_defaults_to_about(client):
    assert post_form(client).headers["location"] == "/about#contact-sent"


def test_invalid_fields_422_json_and_303_error_for_forms(client, mailer):
    r = post_json(client, message="short")
    assert (r.status_code, r.json()) == (422, {"status": "invalid", "fields": ["message"]})
    f = post_form(client, message="short")
    assert (f.status_code, f.headers["location"]) == (303, "/about#contact-error")
    assert mailer.sent == []


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("email", "a@b@example.com"),
        ("email", "ada@localhost"),
        ("email", "ada@example.com\nBcc: x@example.org"),
        ("name", ""),
        ("name", "Ada\nBcc: x@example.org"),
        ("name", "x" * 101),
        ("message", "x" * 5001),
    ],
)
def test_rejects_malformed_fields(client, mailer, field, value):
    r = post_json(client, **{field: value})
    assert (r.status_code, r.json()["fields"]) == (422, [field])
    assert mailer.sent == []


def test_rejects_foreign_return_paths(client, mailer):
    r = post_form(client, **{"return": "https://evil.example"})
    assert r.headers["location"] == "/about#contact-error"
    assert mailer.sent == []


def test_honeypot_looks_sent_and_sends_nothing(client, mailer):
    r = post_json(client, website="http://spam.example.org")
    assert (r.status_code, r.json()) == (200, {"status": "sent"})
    f = post_form(client, website="x", **{"return": "/"})
    assert f.headers["location"] == "/#contact-sent"
    assert mailer.sent == []


def test_too_fast_looks_sent_and_sends_nothing(client, mailer):
    r = post_json(client, elapsed=500)
    assert (r.status_code, r.json()) == (200, {"status": "sent"})
    assert post_form(client, elapsed="500").headers["location"] == "/about#contact-sent"
    assert mailer.sent == []


def test_slow_enough_is_sent(client, mailer):
    assert post_json(client, elapsed=3000).status_code == 200
    assert len(mailer.sent) == 1


def test_empty_elapsed_is_treated_as_absent(client, mailer):
    f = post_form(client, elapsed="")
    assert f.headers["location"] == "/about#contact-sent"
    assert len(mailer.sent) == 1


def test_fourth_message_from_one_ip_in_an_hour_is_limited(client, mailer):
    for _ in range(3):
        assert post_json(client, headers={"X-Forwarded-For": "203.0.113.5"}).status_code == 200
    r = post_json(client, headers={"X-Forwarded-For": "203.0.113.5"})
    assert (r.status_code, r.json()) == (429, {"status": "limited"})
    assert post_json(client, headers={"X-Forwarded-For": "203.0.113.6"}).status_code == 200
    assert len(mailer.sent) == 4


def test_daily_cap_limits_everyone(make_client, mailer, monkeypatch):
    monkeypatch.setenv("CONTACT_DAILY_CAP", "2")
    client = make_client()
    for ip in ("203.0.113.1", "203.0.113.2"):
        assert post_json(client, headers={"X-Forwarded-For": ip}).status_code == 200
    r = post_json(client, headers={"X-Forwarded-For": "203.0.113.3"})
    assert (r.status_code, r.json()) == (429, {"status": "limited"})


def test_smtp_failure_is_unavailable(client, mailer):
    mailer.error = OSError("connection refused")
    r = post_json(client)
    assert (r.status_code, r.json()) == (503, {"status": "unavailable"})


def test_unconfigured_smtp_is_unavailable(make_client, monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "")
    client = make_client()
    client.app.state.mailer = None
    r = post_json(client)
    assert (r.status_code, r.json()) == (503, {"status": "unavailable"})


def test_app_without_smtp_env_builds_no_mailer(monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "")
    assert create_app().state.mailer is None


@pytest.mark.parametrize("case", ["sent", "invalid", "limited", "unavailable", "form"])
def test_never_echoes_the_recipient(client, mailer, caplog, case):
    caplog.set_level("DEBUG")
    if case == "sent":
        r = post_json(client)
    elif case == "invalid":
        r = post_json(client, message="short")
    elif case == "limited":
        for _ in range(3):
            post_json(client)
        r = post_json(client)
    elif case == "unavailable":
        mailer.error = OSError(f"cannot reach {OWNER}")
        r = post_json(client)
    else:
        r = post_form(client)
    assert OWNER not in r.text
    assert OWNER not in str(r.headers)
    assert OWNER not in caplog.text
    assert "hunter2-test" not in caplog.text
    assert GOOD["message"] not in caplog.text


def test_trusts_forwarded_for_only_from_private_peers():
    assert client_ip("10.0.0.1", "203.0.113.9, 10.0.0.2") == "203.0.113.9"
    assert client_ip("172.18.0.4", "203.0.113.9") == "203.0.113.9"
    assert client_ip("1.1.1.1", "198.51.100.7") == "1.1.1.1"
    assert client_ip("10.0.0.1", None) == "10.0.0.1"
    assert client_ip("10.0.0.1", "not-an-ip") == "10.0.0.1"
    assert client_ip("testclient", "198.51.100.7") == "testclient"
