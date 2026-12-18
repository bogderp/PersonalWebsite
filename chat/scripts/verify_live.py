"""Live checks for the spec's open questions; one JSON line per check on stdout.

The owner's key and knowledge export are needed to run these for real:
    ANTHROPIC_API_KEY=... CHAT_KNOWLEDGE_DIR=... python scripts/verify_live.py --all
"""

import argparse
import asyncio
import hashlib
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from dataclasses import dataclass, field
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import ChatSettings  # noqa: E402
from app.copy import load_copy  # noqa: E402
from app.deps import build_deps  # noqa: E402
from app.evals import FALLBACK_MODEL, load_cases, run_eval  # noqa: E402
from app.knowledge import estimate_tokens, load_knowledge  # noqa: E402
from app.ledger import Ledger, worst_case_micro  # noqa: E402
from app.model import Finished, ModelClient, ModelRequest, ProviderError, TextDelta  # noqa: E402
from app.store import Store  # noqa: E402

HAIKU = "claude-haiku-5-5"
SONNET = FALLBACK_MODEL
QUESTION = [{"role": "user", "content": "What roles has this engineer held?"}]

ServerFactory = Callable[[ChatSettings], AbstractAsyncContextManager[tuple[str, int]]]


@dataclass
class Ctx:
    settings: ChatSettings
    make_client: Callable[[str], ModelClient]
    server: ServerFactory
    clock: Callable[[], float] = time.monotonic
    now: Callable[[], float] = time.time
    tmp: Path = field(default_factory=lambda: Path(tempfile.gettempdir()))


def _prompt(ctx: Ctx) -> str:
    return load_knowledge(ctx.settings).system_prompt


async def forced_tool_choice(ctx: Ctx) -> dict:
    req = ModelRequest(
        system="Answer briefly from the documents.",
        messages=QUESTION,
        max_tokens=200,
        tool_choice={"type": "tool", "name": "show_sources"},
    )
    model = ctx.settings.chat_model
    tools: list[str] = []
    try:
        async for ev in ctx.make_client(model).stream(req):
            name = getattr(ev, "name", None)
            if name:
                tools.append(name)
    except ProviderError as e:
        # A 400 and an outage both arrive as "unavailable"; the error text tells them apart.
        if e.kind != "unavailable":
            raise
        return {"model": model, "status": 400, "supported": False, "error": str(e)}
    return {"model": model, "status": 200, "supported": True, "tools": tools}


async def export_tokens(ctx: Ctx) -> dict:
    system = _prompt(ctx)
    estimate = estimate_tokens(system)
    real = await ctx.make_client(ctx.settings.chat_model).count_tokens(system)
    return {"estimate": estimate, "real": real, "ratio": round(estimate / real, 3)}


async def disconnect_usage(ctx: Ctx) -> dict:
    model = ctx.settings.chat_model
    system = _prompt(ctx)
    store = Store(ctx.tmp / "verify-ledger.sqlite3")
    store.init()
    ledger = Ledger(store, ctx.settings)
    amount = worst_case_micro(model, estimate_tokens(system), 200)
    res = ledger.reserve("chat", amount, ctx.now())
    if not hasattr(res, "id"):
        return {"ok": False, "error": "ledger denied the reservation"}
    events = ctx.make_client(model).stream(ModelRequest(system, QUESTION, 200))
    text_seen = False
    async for ev in events:
        if isinstance(ev, TextDelta):
            text_seen = True
            break
    await events.aclose()  # type: ignore[attr-defined]
    with store.immediate() as con:
        row = con.execute(
            "SELECT reserved_micro, settled_micro FROM ledger WHERE id = ?", (res.id,)
        ).fetchone()
    return {
        "text_seen": text_seen,
        "usage_after_close": None,
        "ledger_reserved_micro": row[0],
        "ledger_settled_micro": row[1],
        "still_reserved": row[1] is None,
    }


async def ttft(ctx: Ctx) -> dict:
    system = _prompt(ctx)
    out: dict[str, dict] = {}
    for model in (HAIKU, SONNET):
        start, first = ctx.clock(), None
        async for ev in ctx.make_client(model).stream(ModelRequest(system, QUESTION, 200)):
            if first is None and isinstance(ev, TextDelta):
                first = ctx.clock() - start
        out[model] = {
            "ttft_s": None if first is None else round(first, 3),
            "total_s": round(ctx.clock() - start, 3),
        }
    return {"models": out}


async def cache(ctx: Ctx) -> dict:
    client = ctx.make_client(ctx.settings.chat_model)
    req = ModelRequest(_prompt(ctx), QUESTION, 100)
    usages = []
    for _ in range(2):
        async for ev in client.stream(req):
            if isinstance(ev, Finished):
                usages.append(ev.usage)
    second = usages[1].cache_read if len(usages) == 2 else 0
    return {
        "effort": ctx.settings.chat_effort,
        "first_cache_write": usages[0].cache_write if usages else 0,
        "second_cache_read": second,
        "hit": second > 0,
    }


def _solve(nonce: str, bits: int) -> int:
    n = 0
    while int.from_bytes(hashlib.sha256(f"{nonce}:{n}".encode()).digest(), "big") >> (256 - bits):
        n += 1
    return n


def _rss_mb(pid: int) -> float:
    status = Path(f"/proc/{pid}/status")
    if status.is_file():
        for line in status.read_text().splitlines():
            if line.startswith("VmRSS:"):
                return int(line.split()[1]) / 1024
    out = subprocess.run(["ps", "-o", "rss=", "-p", str(pid)], capture_output=True, text=True)
    return int(out.stdout.strip()) / 1024


async def rss(ctx: Ctx) -> dict:
    terms = load_copy(ctx.settings.chat_knowledge_dir.parent).terms.version
    async with ctx.server(ctx.settings) as (base, pid):
        before = _rss_mb(pid)
        peak = before
        async with httpx.AsyncClient(base_url=base, timeout=120) as http:
            ch = (await http.get("/api/chat/challenge")).json()
            body = {
                "challenge_id": ch["challenge_id"],
                "counter": _solve(ch["nonce"], ch["bits"]),
                "terms_version": terms,
            }
            cid = (await http.post("/api/chat/conversation", json=body)).json()["conversation_id"]
            msg = {"conversation_id": cid, "message": "What did he build?", "website": ""}
            msg["elapsed"] = 60_000
            raw = b""
            async with http.stream("POST", "/api/chat", json=msg) as resp:
                async for chunk in resp.aiter_bytes():
                    raw += chunk
                    peak = max(peak, _rss_mb(pid))
        after = _rss_mb(pid)
    return {
        "rss_before_mb": round(before, 1),
        "rss_peak_mb": round(peak, 1),
        "rss_after_mb": round(after, 1),
        "done": b"event: done" in raw,
    }


async def eval_compare(ctx: Ctx) -> dict:
    s = ctx.settings
    path = Path(s.chat_eval_file) if s.chat_eval_file else s.chat_knowledge_dir / "eval.yaml"
    cases = load_cases(path)
    out: dict[str, dict] = {}
    for model in (HAIKU, SONNET):
        with tempfile.TemporaryDirectory() as tmp:
            deps = build_deps(s.model_copy(update={"data_dir": Path(tmp)}), ctx.make_client(model))
            report = await run_eval(deps, cases)
        out[model] = {"passed": report.passed, "failures": report.failures}
    return {"models": out}


CHECKS = {
    "forced-tool-choice": forced_tool_choice,
    "export-tokens": export_tokens,
    "disconnect-usage": disconnect_usage,
    "ttft": ttft,
    "cache": cache,
    "rss": rss,
    "eval-compare": eval_compare,
}


@asynccontextmanager
async def spawn_server(settings: ChatSettings) -> AsyncIterator[tuple[str, int]]:
    # The bound socket is handed over with --fd, so no port race and nothing to poll.
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    sock.listen()
    sock.set_inheritable(True)
    with tempfile.TemporaryDirectory() as data:
        env = {
            **os.environ,
            "DATA_DIR": data,
            "CHAT_KNOWLEDGE_DIR": str(settings.chat_knowledge_dir),
            "CHAT_POW_BITS": "8",
        }
        proc = await asyncio.create_subprocess_exec(
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--fd",
            str(sock.fileno()),
            cwd=Path(__file__).resolve().parents[1],
            env=env,
            stdout=asyncio.subprocess.DEVNULL,
            pass_fds=[sock.fileno()],
        )
        try:
            yield f"http://127.0.0.1:{sock.getsockname()[1]}", proc.pid
        finally:
            proc.terminate()
            await proc.wait()
            sock.close()


async def run_check(name: str, ctx: Ctx) -> dict:
    try:
        result = await CHECKS[name](ctx)
    except Exception as e:
        return {"check": name, "ok": False, "error": f"{type(e).__name__}: {e}"}
    return {"check": name, "ok": True, **result}


async def amain(
    argv: list[str] | None = None,
    make_client: Callable[[str], ModelClient] | None = None,
    server: ServerFactory | None = None,
) -> int:
    ap = argparse.ArgumentParser(prog="verify_live.py")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--check", action="append", choices=list(CHECKS), default=[])
    ap.add_argument("--dir", type=Path)
    args = ap.parse_args(argv)
    if args.list:
        print("\n".join(CHECKS))
        return 0
    names = list(CHECKS) if args.all else args.check
    if not names:
        ap.error("give --check NAME, --all or --list")

    settings = ChatSettings()
    if args.dir is not None:
        settings.chat_knowledge_dir = args.dir
    if make_client is None:
        if not settings.anthropic_api_key:
            print(
                "ANTHROPIC_API_KEY is not set; the live checks need the owner's key.",
                file=sys.stderr,
            )
            return 2
        from app.model import AnthropicClient

        def make_client(model: str) -> ModelClient:
            return AnthropicClient(settings.model_copy(update={"chat_model": model}))

    with tempfile.TemporaryDirectory() as tmp:
        ctx = Ctx(settings, make_client, server or spawn_server, tmp=Path(tmp))
        for name in names:
            print(json.dumps(await run_check(name, ctx)), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(amain()))
