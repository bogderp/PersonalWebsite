import hashlib

import pytest

from app.botdefence import is_bot_message, issue_challenge, verify_solution
from app.store import Store

BITS = 8


def solve(nonce: str, bits: int) -> int:
    counter = 0
    while True:
        digest = hashlib.sha256(f"{nonce}:{counter}".encode()).digest()
        if int.from_bytes(digest, "big") >> (256 - bits) == 0:
            return counter
        counter += 1


@pytest.fixture
def store(tmp_path):
    s = Store(tmp_path / "chat.sqlite3")
    s.init()
    return s


def test_valid_counter_verifies_once_then_fails(store):
    ch = issue_challenge(store, BITS, 1000.0)
    assert (ch.bits, ch.expires_in) == (BITS, 120)
    counter = solve(ch.nonce, BITS)
    assert verify_solution(store, ch.challenge_id, counter, 1001.0)
    assert not verify_solution(store, ch.challenge_id, counter, 1002.0)


def test_wrong_counter_unknown_id_and_expired_after_120s_fail(store):
    ch = issue_challenge(store, BITS, 1000.0)
    wrong = next(c for c in range(10_000) if c != solve(ch.nonce, BITS) and not _ok(ch.nonce, c))
    assert not verify_solution(store, ch.challenge_id, wrong, 1001.0)
    assert not verify_solution(store, "nope", 0, 1001.0)
    late = issue_challenge(store, BITS, 1000.0)
    assert not verify_solution(store, late.challenge_id, solve(late.nonce, BITS), 1121.0)


def _ok(nonce: str, counter: int) -> bool:
    d = hashlib.sha256(f"{nonce}:{counter}".encode()).digest()
    return int.from_bytes(d, "big") >> (256 - BITS) == 0


def test_filled_honeypot_is_bot():
    assert is_bot_message("x", 5000, True, 1500)
    assert not is_bot_message("", 5000, True, 1500)


def test_first_message_under_1500_ms_or_without_elapsed_is_bot():
    assert is_bot_message("", 1499, True, 1500)
    assert is_bot_message("", None, True, 1500)
    assert not is_bot_message("", 1500, True, 1500)


def test_later_messages_ignore_elapsed():
    assert not is_bot_message("", 0, False, 1500)
    assert not is_bot_message("", None, False, 1500)
