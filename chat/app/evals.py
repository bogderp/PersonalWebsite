"""Eval harness: runs eval.yaml cases through chat_once; matching only, no judge model."""

import argparse
import asyncio
import sys
import tempfile
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from app.config import ChatSettings
from app.deps import Deps, build_deps
from app.model import AnthropicClient, ModelClient
from app.turn import chat_once

FALLBACK_MODEL = "claude-sonnet-5-5"


@dataclass(frozen=True)
class EvalCase:
    id: str
    question: str
    must_include: list[str | list[str]]
    must_not_include: list[str]


@dataclass(frozen=True)
class EvalReport:
    runs: int
    failures: list[str] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return not self.failures


def _case(c: object, index: int, where: str) -> EvalCase:
    if not isinstance(c, dict):
        raise ValueError(f"{where}: entry {index} is not a mapping")
    question = c.get("question", c.get("q"))
    if not isinstance(question, str) or not question.strip():
        raise ValueError(f"{where}: entry {index} has no question (q)")
    return EvalCase(
        id=str(c.get("id") or f"q-{index + 1}"),
        question=question,
        must_include=list(c.get("must_include") or []),
        must_not_include=list(c.get("must_not_include") or []),
    )


def load_cases(path: Path) -> list[EvalCase]:
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or []
    items = raw.get("cases", []) if isinstance(raw, dict) else raw
    if not isinstance(items, list):
        raise ValueError(f"{path}: expected a list of cases")
    return [_case(c, i, str(path)) for i, c in enumerate(items)]


def judge(case: EvalCase, text: str) -> list[str]:
    low = text.lower()
    out: list[str] = []
    for want in case.must_include:
        options = [want] if isinstance(want, str) else want
        if not any(o.lower() in low for o in options):
            out.append(f"{case.id}: missing {' | '.join(options)!r}")
    out += [f"{case.id}: contains {bad!r}" for bad in case.must_not_include if bad.lower() in low]
    return out


async def run_eval(deps: Deps, cases: list[EvalCase], runs: int = 3) -> EvalReport:
    failures: list[str] = []
    for n in range(1, runs + 1):
        for case in cases:
            try:
                reply = await chat_once(deps, case.question)
            except Exception as e:
                failures.append(f"run {n}: {case.id}: {type(e).__name__}")
                continue
            failures += [f"run {n}: {f}" for f in judge(case, reply.text)]
    return EvalReport(runs, failures)


ClientFactory = Callable[[str], ModelClient]


def _live_client(settings: ChatSettings) -> ClientFactory:
    def make(model: str) -> ModelClient:
        return AnthropicClient(settings.model_copy(update={"chat_model": model}))

    return make


async def amain(argv: list[str] | None = None, factory: ClientFactory | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m app.evals")
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--model")
    ap.add_argument("--fallback", default=FALLBACK_MODEL)
    ap.add_argument("--dir", type=Path)
    args = ap.parse_args(argv)

    with tempfile.TemporaryDirectory() as tmp:
        settings = ChatSettings(data_dir=Path(tmp))
        if args.dir is not None:
            settings.chat_knowledge_dir = args.dir
        eval_path = (
            Path(settings.chat_eval_file)
            if settings.chat_eval_file
            else settings.chat_knowledge_dir / "eval.yaml"
        )
        cases = load_cases(eval_path)
        make = factory or _live_client(settings)
        for model in (args.model or settings.chat_model, args.fallback):
            deps = build_deps(settings, model=make(model))
            report = await run_eval(deps, cases, args.runs)
            if report.passed:
                print(f"passed: {model}")
                return 0
            print(f"failed: {model}")
            print("\n".join(f"  {f}" for f in report.failures))
    return 1


def main(argv: list[str] | None = None) -> int:
    return asyncio.run(amain(argv))


if __name__ == "__main__":
    sys.exit(main())
