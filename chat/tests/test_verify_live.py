import asyncio
import json
import os
import socket
from contextlib import asynccontextmanager
from pathlib import Path

import pytest
import uvicorn

from app.deps import build_deps
from app.main import create_app
from app.model import Finished, ModelRequest, ProviderError, TextDelta, ToolCall, Usage
from scripts.verify_live import CHECKS, amain
from tests.fakes import FakeModelClient

KNOWLEDGE = Path(__file__).resolve().parents[2] / "content" / "example" / "knowledge"
USAGE = Usage(input=10, cache_write=0, cache_read=500, output=5)
REPLY = [TextDelta("alpha beta"), Finished(USAGE, "end_turn")]


class RecordingClient(FakeModelClient):
    def __init__(self, script, tokens=10_000):
        super().__init__(script, tokens)
        self.closed = False

    async def stream(self, req: ModelRequest):
        gen = super().stream(req)
        try:
            async for ev in gen:
                yield ev
        finally:
            self.closed = True


def make_factory(script, tokens=10_000):
    clients: list[FakeModelClient] = []

    def make(model: str):
        c = RecordingClient([list(s) for s in script], tokens)
        clients.append(c)
        return c

    return make, clients


@asynccontextmanager
async def inprocess_server(settings, make):
    # The listening socket is bound first, so requests queue until uvicorn accepts them.
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    sock.listen()
    s = settings.model_copy(update={"chat_pow_bits": 4})
    app = create_app(s, build_deps(s, model=make("m")))
    server = uvicorn.Server(uvicorn.Config(app, log_level="warning"))
    task = asyncio.create_task(server.serve(sockets=[sock]))
    try:
        yield f"http://127.0.0.1:{sock.getsockname()[1]}", os.getpid()
    finally:
        server.should_exit = True
        await task
        sock.close()


@pytest.fixture(autouse=True)
def env(monkeypatch, tmp_path):
    monkeypatch.setenv("CHAT_KNOWLEDGE_DIR", str(KNOWLEDGE))
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setenv("ANTHROPIC_API_KEY", "")


async def run(capsys, argv, script, tokens=10_000, with_server=False):
    make, clients = make_factory(script, tokens)
    server = None
    if with_server:

        def server(settings):
            return inprocess_server(settings, make)

    code = await amain(argv, make_client=make, server=server)
    # The in-process app logs its own JSON events to stdout; keep only the check lines.
    lines = [x for x in capsys.readouterr().out.splitlines() if x.startswith('{"check"')]
    return code, lines, clients


async def test_list_names_the_seven_checks(capsys):
    assert await amain(["--list"]) == 0
    assert capsys.readouterr().out.split() == list(CHECKS)
    assert len(CHECKS) == 7


async def test_forced_tool_choice_reports_400_as_unsupported_not_a_crash(capsys):
    code, lines, clients = await run(
        capsys, ["--check", "forced-tool-choice"], [[ProviderError("unavailable")]]
    )
    out = json.loads(lines[0])
    assert (code, out["ok"], out["status"], out["supported"]) == (0, True, 400, False)
    assert clients[0].requests[0].tool_choice == {"type": "tool", "name": "show_sources"}


async def test_forced_tool_choice_reports_200_with_the_tool_called(capsys):
    script = [[ToolCall("show_sources", {"doc_ids": []}), Finished(USAGE, "tool_use")]]
    _, lines, _ = await run(capsys, ["--check", "forced-tool-choice"], script)
    out = json.loads(lines[0])
    assert (out["status"], out["tools"]) == (200, ["show_sources"])


async def test_export_tokens_reports_estimate_and_real_count(capsys):
    _, lines, _ = await run(capsys, ["--check", "export-tokens"], [], tokens=1000)
    out = json.loads(lines[0])
    assert out["real"] == 1000
    assert out["estimate"] > 0 and out["ratio"] == round(out["estimate"] / 1000, 3)


async def test_disconnect_usage_closes_after_first_text_and_leaves_the_ledger_reserved(capsys):
    _, lines, clients = await run(capsys, ["--check", "disconnect-usage"], [REPLY])
    out = json.loads(lines[0])
    assert out["text_seen"] and out["usage_after_close"] is None
    assert out["still_reserved"] and out["ledger_reserved_micro"] > 0
    assert clients[0].closed


async def test_ttft_times_both_models_with_the_injected_clock(capsys, monkeypatch):
    import scripts.verify_live as mod

    ticks = iter(range(0, 100))
    real = mod.Ctx

    def ctx(*a, **k):
        return real(*a, **k, clock=lambda: float(next(ticks)))

    monkeypatch.setattr(mod, "Ctx", ctx)
    _, lines, _ = await run(capsys, ["--check", "ttft"], [REPLY])
    models = json.loads(lines[0])["models"]
    assert set(models) == {"claude-haiku-5-5", "claude-sonnet-5-5"}
    assert models["claude-haiku-5-5"] == {"ttft_s": 1.0, "total_s": 2.0}


async def test_cache_hit_needs_a_second_call_with_cache_read(capsys):
    first = Finished(Usage(10, 900, 0, 5), "end_turn")
    _, lines, _ = await run(
        capsys,
        ["--check", "cache"],
        [[TextDelta("a"), first], [TextDelta("a"), Finished(USAGE, "end_turn")]],
    )
    out = json.loads(lines[0])
    assert (out["first_cache_write"], out["second_cache_read"], out["hit"]) == (900, 500, True)
    assert out["effort"] == "low"


async def test_rss_samples_the_server_during_one_streamed_turn(capsys):
    script = [[TextDelta("hi"), Finished(USAGE, "end_turn")]]
    _, lines, _ = await run(capsys, ["--check", "rss"], script, with_server=True)
    out = json.loads(lines[0])
    assert out["ok"] and out["done"]
    assert out["rss_peak_mb"] >= out["rss_before_mb"] > 0


async def test_eval_compare_runs_the_cases_for_both_models(capsys):
    # Each case gets 3 runs; the replies carry every must_include of the example eval.
    text = "alpha beta"
    script = [[TextDelta(text), Finished(USAGE, "end_turn")]] * 60
    _, lines, _ = await run(capsys, ["--check", "eval-compare"], script)
    out = json.loads(lines[0])
    assert set(out["models"]) == {"claude-haiku-5-5", "claude-sonnet-5-5"}
    assert all("passed" in m and "failures" in m for m in out["models"].values())


async def test_every_check_prints_exactly_one_json_line(capsys):
    script = [REPLY] * 60
    _, lines, _ = await run(capsys, ["--all"], script, with_server=True)
    assert [json.loads(line)["check"] for line in lines] == list(CHECKS)


async def test_a_failing_check_prints_ok_false_and_the_run_continues(capsys, tmp_path):
    empty = tmp_path / "none"
    empty.mkdir()
    _, lines, _ = await run(capsys, ["--check", "export-tokens", "--dir", str(empty)], [])
    out = json.loads(lines[0])
    assert out["ok"] is False and "ExportMissing" in out["error"]


async def test_missing_key_exits_2_with_a_message(capsys):
    assert await amain(["--check", "cache"]) == 2
    assert "ANTHROPIC_API_KEY" in capsys.readouterr().err
