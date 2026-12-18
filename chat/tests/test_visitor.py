import pytest

from app.config import ChatSettings
from app.store import Store
from app.visitor import client_ip, load_secret, visitor_key

SECRET = b"s" * 32


def test_ipv6_in_one_64_share_a_key_and_other_64s_differ():
    a = visitor_key("2001:db8:1:2::1", SECRET)
    assert a == visitor_key("2001:db8:1:2:ffff:ffff:ffff:ffff", SECRET)
    assert a != visitor_key("2001:db8:1:3::1", SECRET)
    assert len(a) == 32


def test_ipv4_mapped_ipv6_equals_ipv4():
    assert visitor_key("::ffff:203.0.113.9", SECRET) == visitor_key("203.0.113.9", SECRET)


def test_key_contains_no_raw_ip():
    key = visitor_key("203.0.113.9", SECRET)
    assert "203" not in key and "113" not in key
    assert key != visitor_key("203.0.113.9", b"t" * 32)


def test_x_forwarded_for_is_ignored_from_a_public_peer():
    assert client_ip("1.1.1.1", "8.8.8.8") == "1.1.1.1"
    assert client_ip("10.0.0.2", "8.8.8.8, 10.0.0.5") == "8.8.8.8"
    assert client_ip("10.0.0.2", None) == "10.0.0.2"


@pytest.fixture
def store(tmp_path):
    s = Store(tmp_path / "chat.sqlite3")
    s.init()
    return s


def test_secret_is_generated_once_and_persists_across_store_reopen(tmp_path):
    first = Store(tmp_path / "chat.sqlite3")
    first.init()
    secret = load_secret(first, ChatSettings())
    assert len(secret) >= 32
    again = Store(tmp_path / "chat.sqlite3")
    again.init()
    assert load_secret(again, ChatSettings()) == secret


def test_env_secret_wins(store):
    assert load_secret(store, ChatSettings(chat_secret="abc")) == b"abc"


@pytest.mark.parametrize("bad", ["", "not-an-ip", "fe80::1%eth0"])
def test_unparseable_ip_still_yields_a_key(bad):
    assert len(visitor_key(bad, SECRET)) == 32
