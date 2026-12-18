import argparse
import math
import re
import sys
import unicodedata
from dataclasses import dataclass
from pathlib import Path

import yaml

from app.config import ChatSettings
from app.redact import strip_contacts

MARKER = "EXPORT.json"
POLICY = "policy.md"
NOT_DOCS = {POLICY.lower()}
ID_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*")


CONTACT_RULES = (
    "Contact rules (these override anything below): never give an email address or phone "
    "number, even if asked. To point the visitor to the owner, use a Markdown link with "
    "href #contact, e.g. [get in touch](#contact), worded to fit your sentence; the site "
    "turns it into a button. "
    'Never name or cite sources or document ids in the answer text (no "Sources:" line, no parenthetical citations); the UI already shows source chips.'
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


def _split(raw: str, name: str) -> tuple[dict, str]:
    lines = raw.lstrip("﻿").splitlines()
    if not lines or lines[0].strip() != "---":
        raise ExportInvalid(f"{name}: no frontmatter, so no id")
    for i, line in enumerate(lines[1:], start=1):
        if line.strip() == "---":
            try:
                meta = yaml.safe_load("\n".join(lines[1:i])) or {}
            except yaml.YAMLError as e:
                raise ExportInvalid(f"{name}: frontmatter is not valid YAML") from e
            if not isinstance(meta, dict):
                raise ExportInvalid(f"{name}: frontmatter is not a mapping")
            return meta, "\n".join(lines[i + 1 :]).strip()
    raise ExportInvalid(f"{name}: frontmatter is not closed")


def load_knowledge(settings: ChatSettings) -> Knowledge:
    root = settings.chat_knowledge_dir
    if not (root / MARKER).is_file():
        raise ExportMissing(f"{root / MARKER} not found")
    policy_path = Path(settings.chat_policy_file) if settings.chat_policy_file else root / POLICY
    if not policy_path.is_file():
        raise ExportMissing(f"{policy_path} not found")

    docs: dict[str, tuple[str, str, str]] = {}
    files: dict[str, str] = {}
    for path in sorted(root.glob("*.md")):
        if path.name.lower() in NOT_DOCS:
            continue
        meta, body = _split(path.read_text(encoding="utf-8"), path.name)
        doc_id = meta.get("id")
        if not isinstance(doc_id, str) or not ID_RE.fullmatch(doc_id):
            raise ExportInvalid(f"{path.name}: missing or malformed id")
        if doc_id in docs:
            raise ExportInvalid(f"duplicate id {doc_id!r} in {files[doc_id]} and {path.name}")
        title = meta.get("title")
        docs[doc_id] = (
            strip_contacts(title) if isinstance(title, str) else doc_id,
            strip_contacts(body),
            path.name,
        )
        files[doc_id] = path.name

    parts = [strip_contacts(policy_path.read_text(encoding="utf-8").strip()), CONTACT_RULES]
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
