import hashlib
import hmac
import ipaddress
import secrets

from app.config import ChatSettings
from app.store import Store


def client_ip(peer: str, forwarded_for: str | None) -> str:
    """Right-most public X-Forwarded-For entry, read only behind a private peer; else the peer."""
    try:
        private = ipaddress.ip_address(peer).is_private
    except ValueError:
        return peer
    if not private or not forwarded_for:
        return peer
    for entry in reversed(forwarded_for.split(",")):
        try:
            ip = ipaddress.ip_address(entry.strip())
        except ValueError:
            continue
        if not (ip.is_private or ip.is_loopback or ip.is_link_local):
            return str(ip)
    return peer


def _canonical(ip: str) -> str:
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return ip
    if isinstance(addr, ipaddress.IPv6Address):
        if addr.ipv4_mapped is not None:
            return str(addr.ipv4_mapped)
        # A /64 is one subscriber; per-address keys would let one host dodge every limit.
        return str(ipaddress.ip_network(f"{addr}/64", strict=False).network_address) + "/64"
    return str(addr)


def visitor_key(ip: str, secret: bytes) -> str:
    return hmac.new(secret, _canonical(ip).encode(), hashlib.sha256).hexdigest()[:32]


def load_secret(store: Store, settings: ChatSettings) -> bytes:
    if settings.chat_secret:
        return settings.chat_secret.encode()
    with store.immediate() as con:
        row = con.execute("SELECT value FROM kv WHERE key = 'secret'").fetchone()
        if row:
            return bytes.fromhex(row[0])
        fresh = secrets.token_bytes(32)
        con.execute("INSERT INTO kv (key, value) VALUES ('secret', ?)", (fresh.hex(),))
        return fresh
