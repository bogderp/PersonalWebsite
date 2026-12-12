import asyncio
import contextlib

from fastapi import APIRouter, Request, Response, WebSocket

from app.contact import client_ip
from app.sky.hub import Hub
from app.sky.lobby import Refused
from app.sky.protocol import (
    CLOSE_ABUSE,
    CLOSE_FULL,
    CLOSE_ORIGIN,
    IDLE_S,
    MAX_MSG_BYTES,
    SKY_V,
    Bucket,
    encode_hi,
    parse_client,
)

router = APIRouter()
STRIKES = 3


@router.get("/api/sky")
def sky_status(request: Request, response: Response) -> dict[str, object]:
    response.headers["Cache-Control"] = "no-store"
    return {"v": SKY_V, "open": request.app.state.settings.sky_enabled}


async def _sender(ws: WebSocket, hub: Hub, cid: int) -> None:
    box = hub.outboxes[cid]
    with contextlib.suppress(Exception):
        while True:
            await ws.send_text(await box.get())


@router.websocket("/api/sky/ws")
async def sky_ws(ws: WebSocket) -> None:
    settings = ws.app.state.settings
    hub: Hub = ws.app.state.sky
    peer = ws.client.host if ws.client else ""
    ip = client_ip(peer, ws.headers.get("x-forwarded-for"))

    # Refusals accept first so the browser sees the close code, not a bare 1006.
    refusal: int | None = None
    cid = 0
    if not settings.sky_enabled:
        refusal = CLOSE_FULL
    elif settings.public_host and ws.headers.get("origin") != f"https://{settings.public_host}":
        refusal = CLOSE_ORIGIN
    else:
        try:
            cid = hub.lobby.admit(ip)
        except Refused as e:
            refusal = e.code
    await ws.accept()
    if refusal is not None:
        await ws.close(code=refusal)
        return

    hub.attach(cid)
    sender = asyncio.create_task(_sender(ws, hub, cid))
    try:
        await ws.send_text(encode_hi(cid))
        bucket, strikes = Bucket(), 0
        while True:
            try:
                msg = await asyncio.wait_for(ws.receive(), IDLE_S)
            except TimeoutError:
                await ws.close(code=1000)
                return
            if msg["type"] == "websocket.disconnect":
                return
            raw = msg.get("text") or msg.get("bytes") or ""
            if len(raw) > MAX_MSG_BYTES:
                await ws.close(code=CLOSE_ABUSE)
                return
            if not bucket.take(hub.now()):
                strikes += 1
                if strikes >= STRIKES:
                    await ws.close(code=CLOSE_ABUSE)
                    return
                continue
            parsed = parse_client(raw)
            if parsed == "land":
                hub.lobby.land(cid)
            elif isinstance(parsed, tuple):
                hub.lobby.pose(cid, parsed, hub.now())
    finally:
        sender.cancel()
        hub.detach(cid)
