from pathlib import Path

from app.config import ChatSettings
from app.deps import build_deps
from app.evals import EvalCase, amain, judge, load_cases, run_eval
from app.model import Finished, TextDelta, Usage
from tests.fakes import FakeModelClient

KNOWLEDGE = Path(__file__).resolve().parents[2] / "content" / "example" / "knowledge"
USAGE = Usage(input=1, cache_write=0, cache_read=0, output=1)
CASE = EvalCase("c", "q?", ["alpha", ["beta", "gamma"]], ["nope"])


def reply(text: str) -> list:
    return [TextDelta(text), Finished(USAGE, "end_turn")]


def make(tmp_path, script):
    settings = ChatSettings(data_dir=tmp_path, chat_knowledge_dir=KNOWLEDGE)
    return build_deps(settings, model=FakeModelClient(script))


def write_eval(tmp_path) -> Path:
    d = tmp_path / "content" / "knowledge"
    d.mkdir(parents=True)
    (d.parent / "ask-agent.yaml").write_bytes((KNOWLEDGE.parent / "ask-agent.yaml").read_bytes())
    for f in KNOWLEDGE.iterdir():
        if f.name != "eval.yaml":
            (d / f.name).write_bytes(f.read_bytes())
    (d / "eval.yaml").write_text(
        "cases:\n  - id: c\n    question: q?\n    must_include: [alpha]\n    must_not_include: []\n"
    )
    return d


def factory(scripts: dict[str, list]):
    used: list[str] = []

    def make_client(model: str):
        used.append(model)
        return FakeModelClient(scripts[model])

    return make_client, used


def test_must_include_is_case_insensitive_and_any_of_groups_match_one():
    assert judge(CASE, "ALPHA and Gamma") == []
    assert judge(CASE, "alpha only") == ["c: missing 'beta | gamma'"]


def test_must_not_include_fails_the_case():
    assert judge(CASE, "alpha beta NOPE") == ["c: contains 'nope'"]


async def test_three_clean_runs_pass(tmp_path):
    deps = make(tmp_path, [reply("alpha beta")] * 3)
    assert (await run_eval(deps, [CASE])).passed


async def test_one_failure_in_the_second_run_fails_the_eval(tmp_path):
    deps = make(tmp_path, [reply("alpha beta"), reply("alpha"), reply("alpha beta")])
    report = await run_eval(deps, [CASE])
    assert report.failures == ["run 2: c: missing 'beta | gamma'"]


async def test_fallback_model_is_used_only_after_the_primary_fails(tmp_path):
    args = ["--dir", str(write_eval(tmp_path)), "--model", "p", "--fallback", "f"]
    make_client, used = factory({"p": [reply("alpha")] * 3, "f": [reply("alpha")] * 3})
    assert await amain(args, make_client) == 0
    assert used == ["p"]
    make_client, used = factory({"p": [reply("x")] * 3, "f": [reply("alpha")] * 3})
    assert await amain(args, make_client) == 0
    assert used == ["p", "f"]


async def test_neither_model_passing_exits_1(tmp_path):
    args = ["--dir", str(write_eval(tmp_path)), "--model", "p", "--fallback", "f"]
    make_client, _ = factory({"p": [reply("x")] * 3, "f": [reply("y")] * 3})
    assert await amain(args, make_client) == 1


def test_example_fixture_cases_load():
    cases = load_cases(KNOWLEDGE / "eval.yaml")
    assert len(cases) == 4
    assert isinstance(cases[0].must_include[0], list)


async def test_eval_uses_chat_once_and_never_touches_the_ledger(tmp_path):
    deps = make(tmp_path, [reply("alpha beta")])
    await run_eval(deps, [CASE], runs=1)
    with deps.store.immediate() as con:
        assert con.execute("SELECT count(*) FROM ledger").fetchone()[0] == 0
