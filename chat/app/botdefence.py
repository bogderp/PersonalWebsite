import hashlib
import secrets
from dataclasses import dataclass

from app.store import Store

TTL_S = 120


@dataclass(frozen=True)
class Challenge:
    challenge_id: str
    nonce: str
    bits: int
    expires_in: int


def issue_challenge(store: Store, bits: int, now: float) -> Challenge:
    cid = secrets.token_urlsafe(16)
    nonce = secrets.token_hex(16)
    with store.immediate() as con:
        con.execute("DELETE FROM challenges WHERE expires_at < ?", (int(now) - TTL_S,))
        con.execute(
            "INSERT INTO challenges (id, nonce, bits, expires_at) VALUES (?, ?, ?, ?)",
            (cid, nonce, bits, int(now) + TTL_S),
        )
    return Challenge(cid, nonce, bits, TTL_S)


def verify_solution(store: Store, challenge_id: str, counter: int, now: float) -> bool:
    # Burned on first attempt, right or wrong, so a challenge cannot be ground twice.
    with store.immediate() as con:
        row = con.execute(
            "SELECT nonce, bits, expires_at FROM challenges WHERE id = ? AND used = 0",
            (challenge_id,),
        ).fetchone()
        if row is None:
            return False
        con.execute("UPDATE challenges SET used = 1 WHERE id = ?", (challenge_id,))
    nonce, bits, expires_at = row
    if now > expires_at or counter < 0:
        return False
    digest = hashlib.sha256(f"{nonce}:{counter}".encode()).digest()
    return int.from_bytes(digest, "big") >> (256 - bits) == 0


def is_bot_message(website: str, elapsed: int | None, first_message: bool, min_ms: int) -> bool:
    if website:
        return True
    return first_message and (elapsed is None or elapsed < min_ms)
