import ipaddress
import json
import logging
from typing import Any
from urllib.parse import parse_qs

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, RedirectResponse, Response

from app.config import Settings

router = APIRouter()
log = logging.getLogger("contact")

RETURNS = {"/", "/about"}
DEFAULT_RETURN = "/about"
# The web client sends "chat"; the spec says "ask". Both are accepted.
SOURCES = {"form", "chat", "ask"}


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


def _has_control(value: str) -> bool:
    return any(ord(c) < 32 or ord(c) == 127 for c in value)


def _valid_email(value: str) -> bool:
    # Reply-To takes the address verbatim, so list and display-name syntax is refused.
    if not 3 <= len(value) <= 254 or _has_control(value) or any(c in value for c in ' \t,;<>"'):
        return False
    local, sep, domain = value.partition("@")
    return bool(
        sep and local and "@" not in domain and "." in domain.strip(".") and domain[0] != "."
    )


def _invalid_fields(f: dict[str, str], ret_ok: bool, source_ok: bool) -> list[str]:
    bad = []
    if not 1 <= len(f["name"]) <= 100 or _has_control(f["name"]):
        bad.append("name")
    if not _valid_email(f["email"]):
        bad.append("email")
    if not 10 <= len(f["message"]) <= 5000:
        bad.append("message")
    if not ret_ok:
        bad.append("return")
    if not source_ok:
        bad.append("source")
    return bad


def _parse(raw: bytes, content_type: str) -> dict[str, str]:
    if "application/json" in content_type:
        data: Any = json.loads(raw or b"{}")
        if not isinstance(data, dict):
            return {}
        return {k: "" if v is None else str(v) for k, v in data.items()}
    parsed = parse_qs(raw.decode("utf-8", "replace"), keep_blank_values=True)
    return {k: v[0] for k, v in parsed.items()}


def _elapsed_ms(value: str) -> int | None:
    # Empty or non-numeric counts as absent: the honeypot and rate limits still apply.
    try:
        return int(float(value.strip()))
    except ValueError, OverflowError:
        return None


@router.post("/api/contact")
async def post_contact(request: Request) -> Response:
    settings: Settings = request.app.state.settings
    wants_json = "application/json" in request.headers.get("accept", "")

    try:
        fields = _parse(await request.body(), request.headers.get("content-type", ""))
    except ValueError:
        fields = {}
    f = {k: fields.get(k, "").strip() for k in ("name", "email", "message")}
    ret = fields.get("return", "").strip() or DEFAULT_RETURN
    ret_ok = wants_json or ret in RETURNS
    source = fields.get("source", "").strip() or "form"
    target = ret if ret in RETURNS else DEFAULT_RETURN

    def reply(status: str, code: int, extra: dict[str, Any] | None = None) -> Response:
        if wants_json:
            return JSONResponse({"status": status, **(extra or {})}, status_code=code)
        anchor = "contact-sent" if status == "sent" else "contact-error"
        return RedirectResponse(f"{target}#{anchor}", status_code=303)

    elapsed = _elapsed_ms(fields.get("elapsed", ""))
    if fields.get("website", "").strip() or (
        elapsed is not None and elapsed < settings.contact_min_ms
    ):
        return reply("sent", 200)

    bad = _invalid_fields(f, ret_ok, source in SOURCES)
    if bad:
        return reply("invalid", 422, {"fields": bad})

    mailer = request.app.state.mailer
    if mailer is None:
        return reply("unavailable", 503)

    peer = request.client.host if request.client else "unknown"
    ip = client_ip(peer, request.headers.get("x-forwarded-for"))
    if not await run_in_threadpool(request.app.state.limiter.allow, ip):
        return reply("limited", 429)

    body = f"From: {f['name']} <{f['email']}>\nSource: {source}\n\n{f['message']}\n"
    try:
        await run_in_threadpool(mailer.send, f"Site message from {f['name']}", body, f["email"])
    except Exception as exc:
        # Type only: exception text can carry the recipient or credentials.
        log.warning("contact send failed: %s", type(exc).__name__)
        return reply("unavailable", 503)
    return reply("sent", 200)
