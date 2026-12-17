import smtplib

from app.config import ChatSettings
from app.mailer import SmtpMailer


class FakeSMTP:
    instances: list[FakeSMTP] = []

    def __init__(self, host, port, timeout=None):
        self.args = (host, port, timeout)
        self.calls: list[tuple] = []
        FakeSMTP.instances.append(self)

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def starttls(self, context=None):
        self.calls.append(("starttls",))

    def login(self, user, password):
        self.calls.append(("login", user, password))

    def send_message(self, msg):
        self.calls.append(("send", msg))


def test_smtp_mailer_builds_the_message_and_logs_in(monkeypatch, chat_env):
    for k, v in {
        "CONTACT_TO": "owner@test.invalid",
        "SMTP_HOST": "smtp.test.invalid",
        "SMTP_USER": "mailer",
        "SMTP_PASSWORD": "pw",
        "SMTP_FROM": "site@test.invalid",
    }.items():
        monkeypatch.setenv(k, v)
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    SmtpMailer(ChatSettings()).send("Subj", "Body", "visitor@test.invalid")
    smtp = FakeSMTP.instances[-1]
    assert smtp.args == ("smtp.test.invalid", 587, 10)
    assert [c[0] for c in smtp.calls] == ["starttls", "login", "send"]
    assert smtp.calls[1][1:] == ("mailer", "pw")
    msg = smtp.calls[2][1]
    assert msg["Subject"] == "Subj"
    assert msg["From"] == "site@test.invalid"
    assert msg["To"] == "owner@test.invalid"
    assert msg["Reply-To"] == "visitor@test.invalid"
    assert msg.get_content().strip() == "Body"
