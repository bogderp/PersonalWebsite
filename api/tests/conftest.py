from collections.abc import Callable, Iterator
from contextlib import ExitStack

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture
def make_client() -> Iterator[Callable[[], TestClient]]:
    # Entering the client runs the lifespan, which records started_at.
    with ExitStack() as stack:
        yield lambda: stack.enter_context(TestClient(create_app()))


@pytest.fixture
def client(make_client: Callable[[], TestClient]) -> TestClient:
    return make_client()
