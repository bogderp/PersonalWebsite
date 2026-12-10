import time
from collections.abc import Callable, Iterator
from contextlib import ExitStack
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

OWNER = "owner@test.invalid"


class FakeMailer:
    def __init__(self) -> None:
        self.sent: list[dict[str, str]] = []
        self.error: Exception | None = None
        self.delay = 0.0

    def send(self, subject: str, body: str, reply_to: str) -> None:
        time.sleep(self.delay)
        if self.error:
            raise self.error
        self.sent.append({"subject": subject, "body": body, "reply_to": reply_to})


@pytest.fixture(autouse=True)
def contact_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setenv("CONTACT_TO", OWNER)
    monkeypatch.setenv("SMTP_HOST", "smtp.test.invalid")
    monkeypatch.setenv("SMTP_USER", "mailer")
    monkeypatch.setenv("SMTP_PASSWORD", "hunter2-test")
    monkeypatch.setenv("SMTP_FROM", "site@test.invalid")


@pytest.fixture
def mailer() -> FakeMailer:
    return FakeMailer()


@pytest.fixture
def make_client(mailer: FakeMailer) -> Iterator[Callable[[], TestClient]]:
    # Entering the client runs the lifespan, which records started_at.
    # The private peer address lets tests drive X-Forwarded-For.
    def build() -> TestClient:
        client = stack.enter_context(TestClient(create_app(), client=("10.0.0.1", 50000)))
        client.app.state.mailer = mailer
        return client

    with ExitStack() as stack:
        yield build


@pytest.fixture
def client(make_client: Callable[[], TestClient]) -> TestClient:
    return make_client()
