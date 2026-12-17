import ssl
import threading
import time

import pytest

from app.config import Settings
from app.contact import client_ip
from app.mailer import SmtpMailer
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
        assert post_json(client, headers={"X-Forwarded-For": "8.8.8.5"}).status_code == 200
    r = post_json(client, headers={"X-Forwarded-For": "8.8.8.5"})
    assert (r.status_code, r.json()) == (429, {"status": "limited"})
    assert post_json(client, headers={"X-Forwarded-For": "8.8.8.6"}).status_code == 200
    assert len(mailer.sent) == 4


def test_daily_cap_limits_everyone(make_client, mailer, monkeypatch):
    monkeypatch.setenv("CONTACT_DAILY_CAP", "2")
    client = make_client()
    for ip in ("8.8.8.1", "8.8.8.2"):
        assert post_json(client, headers={"X-Forwarded-For": ip}).status_code == 200
    r = post_json(client, headers={"X-Forwarded-For": "8.8.8.3"})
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
    assert client_ip("10.0.0.1", "9.9.9.9, 10.0.0.2") == "9.9.9.9"
    assert client_ip("172.18.0.4", "9.9.9.9") == "9.9.9.9"
    assert client_ip("1.1.1.1", "8.8.4.4") == "1.1.1.1"
    assert client_ip("10.0.0.1", None) == "10.0.0.1"
    assert client_ip("10.0.0.1", "not-an-ip") == "10.0.0.1"
    assert client_ip("10.0.0.1", "192.168.1.5, 127.0.0.1") == "10.0.0.1"
    assert client_ip("testclient", "8.8.4.4") == "testclient"


def test_rightmost_public_forwarded_entry_wins():
    assert client_ip("10.0.0.1", "6.6.6.6, 9.9.9.9, 10.0.0.2") == "9.9.9.9"


def test_spoofed_first_forwarded_entry_does_not_change_the_bucket(client, mailer):
    for i in range(3):
        h = {"X-Forwarded-For": f"6.6.6.{i}, 9.9.9.9"}
        assert post_json(client, headers=h).status_code == 200
    r = post_json(client, headers={"X-Forwarded-For": "6.6.6.9, 9.9.9.9"})
    assert r.status_code == 429


def test_absent_forwarded_for_uses_the_peer_bucket(client, mailer):
    for _ in range(3):
        assert post_json(client).status_code == 200
    assert post_json(client).status_code == 429


@pytest.mark.parametrize("elapsed", ["inf", "nan", "1e999"])
def test_non_finite_elapsed_is_treated_as_absent(client, mailer, elapsed):
    assert post_form(client, elapsed=elapsed).headers["location"] == "/about#contact-sent"
    raw = (
        '{"name":"Ada","email":"ada@example.com","message":"Long enough message.","elapsed":1e999}'
    )
    r = client.post(
        "/api/contact", content=raw, headers={**JSON, "Content-Type": "application/json"}
    )
    assert (r.status_code, r.json()) == (200, {"status": "sent"})
    assert len(mailer.sent) == 2


@pytest.mark.parametrize(
    "email",
    [
        "a,b@example.com",
        "a@example.com,b@example.org",
        "a;b@example.com",
        "<a@example.com>",
        '"a"@example.com',
        "a b@example.com",
    ],
)
def test_rejects_reply_to_redirecting_emails(client, mailer, email):
    r = post_json(client, email=email)
    assert (r.status_code, r.json()["fields"]) == (422, ["email"])
    assert mailer.sent == []


def test_blocking_send_does_not_stall_other_requests(client, mailer):
    mailer.delay = 1.0
    t = threading.Thread(target=post_json, args=(client,))
    t.start()
    time.sleep(0.2)
    start = time.monotonic()
    assert client.get("/api/status").status_code == 200
    assert time.monotonic() - start < 0.5
    t.join()
    assert len(mailer.sent) == 1


def test_starttls_gets_a_verifying_context(monkeypatch):
    calls = {}

    class Smtp:
        def __init__(self, *a, **k): ...

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def starttls(self, context=None):
            calls["ctx"] = context

        def login(self, *a): ...

        def send_message(self, *a): ...

    monkeypatch.setattr("app.mailer.smtplib.SMTP", Smtp)
    monkeypatch.setenv("SMTP_PORT", "587")
    SmtpMailer(Settings()).send("s", "b", "a@example.com")
    assert calls["ctx"].verify_mode == ssl.CERT_REQUIRED
    assert calls["ctx"].check_hostname is True


def test_json_mode_ignores_bad_return(client, mailer):
    r = post_json(client, **{"return": "/evil"})
    assert (r.status_code, r.json()) == (200, {"status": "sent"})
    assert len(mailer.sent) == 1


def test_form_mode_still_rejects_bad_return(client, mailer):
    r = post_form(client, **{"return": "/evil"})
    assert (r.status_code, r.headers["location"]) == (303, "/about#contact-error")
    assert mailer.sent == []


@pytest.mark.parametrize("source", ["chat", "ask"])
def test_source_is_recorded_in_email_body(client, mailer, source):
    post_json(client, source=source)
    lines = mailer.sent[0]["body"].splitlines()
    assert lines[0].startswith("From: ")
    assert lines[1] == f"Source: {source}"


def test_source_defaults_to_form(client, mailer):
    post_json(client)
    assert "Source: form" in mailer.sent[0]["body"]


def test_unknown_source_is_422(client, mailer):
    r = post_json(client, source="nope")
    assert (r.status_code, r.json()["fields"]) == (422, ["source"])
    assert mailer.sent == []


def test_source_chat_does_not_unlock_more_messages(client, mailer):
    codes = [post_json(client, source="chat", **{"return": "/evil"}).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]
