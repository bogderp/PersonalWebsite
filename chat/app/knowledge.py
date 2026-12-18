import argparse
import html
import math
import re
import sys
import unicodedata
from dataclasses import dataclass
from pathlib import Path

import yaml

from app.config import ChatSettings
from app.redact import strip_contacts

BUNDLE = "knowledge.md"
ID_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*")


CONTACT_RULES = (
    "Contact rules (these override anything below): never give an email address or phone "
    "number, even if asked. To point the visitor to the owner, use a Markdown link with "
    "href #contact, e.g. [get in touch](#contact), worded to fit your sentence; the site "
    "turns it into a button. "
    "Never name or cite sources or document ids in the answer text "
    '(no "Sources:" line, no parenthetical citations); the UI already shows source chips.'
)


class ExportMissing(Exception):
    pass


class ExportInvalid(Exception):
    pass


@dataclass(frozen=True)
class Knowledge:
    system_prompt: str
    doc_ids: frozenset[str]
    _titles: dict[str, str]
    _texts: dict[str, str]

    def title_of(self, doc_id: str) -> str:
        return self._titles[doc_id]

    def text_of(self, doc_id: str) -> str:
        return self._texts[doc_id]


def normalise(s: str) -> str:
    return " ".join(unicodedata.normalize("NFC", s).split())


def verbatim(quote: str, doc_text: str) -> bool:
    q = normalise(quote)
    # Only whitespace is forgiven; quotes and case must match the doc exactly.
    return bool(q) and q in normalise(doc_text)


def estimate_tokens(text: str) -> int:
    return math.ceil(len(text) / 3)


_POLICY_RE = re.compile(r"<policy>\n?(.*?)\n?</policy>", re.S)
_DOC_RE = re.compile(r'<doc id="([^"]*)"(?: title="([^"]*)")?>\n?(.*?)\n?</doc>', re.S)


COMMON_ID = "common-questions"
COMMON_TITLE = "Common questions"


def _common_questions(path: Path) -> str | None:
    """The owner's written Q&A as one doc; None when ask.yaml is absent or empty."""
    if not path.is_file():
        return None
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as e:
        raise ExportInvalid(f"{path.name}: {e}") from e
    if raw is None or raw == []:
        return None
    if not isinstance(raw, list):
        raise ExportInvalid(f"{path.name}: expected a list of entries")
    for e in raw:
        if not isinstance(e, dict) or not all(
            isinstance(e.get(k), str) and e[k].strip() for k in ("question", "answer")
        ):
            raise ExportInvalid(f"{path.name}: every entry needs a question and an answer")
        if "order" in e and (isinstance(e["order"], bool) or not isinstance(e["order"], int)):
            raise ExportInvalid(f"{path.name}: order must be an integer")
    ordered = sorted(raw, key=lambda e: (e.get("order", math.inf), str(e.get("id", ""))))
    return "\n\n".join(f"Q: {e['question'].strip()}\nA: {e['answer'].strip()}" for e in ordered)


def load_knowledge(settings: ChatSettings) -> Knowledge:
    path = settings.chat_knowledge_dir / BUNDLE
    if not path.is_file():
        raise ExportMissing(f"{path} not found")
    raw = path.read_text(encoding="utf-8").lstrip("\ufeff")

    policy = _POLICY_RE.search(raw)
    if policy is None or not policy.group(1).strip():
        raise ExportInvalid(f"{BUNDLE}: missing <policy> block")

    docs: dict[str, tuple[str, str]] = {}
    for m in _DOC_RE.finditer(raw, policy.end()):
        doc_id = html.unescape(m.group(1))
        if not ID_RE.fullmatch(doc_id):
            raise ExportInvalid(f"{BUNDLE}: malformed doc id {doc_id!r}")
        if doc_id in docs:
            raise ExportInvalid(f"{BUNDLE}: duplicate id {doc_id!r}")
        title = html.unescape(m.group(2)) if m.group(2) else doc_id
        docs[doc_id] = (strip_contacts(title), strip_contacts(m.group(3).strip()))
    if raw[policy.end() :].count("<doc ") != len(docs):
        raise ExportInvalid(f"{BUNDLE}: a <doc> block is malformed or unclosed")

    if (common := _common_questions(settings.chat_knowledge_dir.parent / "ask.yaml")) is not None:
        if COMMON_ID in docs:
            raise ExportInvalid(f"{BUNDLE}: duplicate id {COMMON_ID!r}")
        docs[COMMON_ID] = (strip_contacts(COMMON_TITLE), strip_contacts(common))

    parts = [strip_contacts(policy.group(1).strip()), CONTACT_RULES]
    parts += [f'<doc id="{i}">\n{docs[i][1]}\n</doc>' for i in sorted(docs)]
    return Knowledge(
        system_prompt="\n\n".join(parts),
        doc_ids=frozenset(docs),
        _titles={i: d[0] for i, d in docs.items()},
        _texts={i: d[1] for i, d in docs.items()},
    )


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m app.knowledge")
    ap.add_argument("--check", action="store_true", required=True)
    ap.add_argument("--dir", type=Path)
    args = ap.parse_args(argv)
    settings = ChatSettings()
    if args.dir is not None:
        settings.chat_knowledge_dir = args.dir

    problems: list[str] = []
    try:
        k = load_knowledge(settings)
    except (ExportMissing, ExportInvalid) as e:
        problems.append(str(e))
        k = None
    root = settings.chat_knowledge_dir
    eval_path = Path(settings.chat_eval_file) if settings.chat_eval_file else root / "eval.yaml"
    if k is not None and not eval_path.is_file():
        problems.append(f"{eval_path} not found")
    if problems:
        print("\n".join(f"problem: {p}" for p in problems))
        return 1
    print(f"ok: {len(k.doc_ids)} docs, about {estimate_tokens(k.system_prompt)} tokens")
    return 0


if __name__ == "__main__":
    sys.exit(main())
