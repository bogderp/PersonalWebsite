import json
from pathlib import Path

import pytest
import yaml

from app.config import ChatSettings
from app.knowledge import (
    ExportInvalid,
    ExportMissing,
    estimate_tokens,
    load_knowledge,
    main,
    normalise,
    verbatim,
)

EXAMPLE = Path(__file__).resolve().parents[2] / "content" / "example" / "knowledge"


def make_dir(
    tmp_path: Path, docs: dict[str, str] | None = None, policy: str | None = "RULES"
) -> Path:
    (tmp_path / "EXPORT.json").write_text(json.dumps({"version": 1}))
    if policy is not None:
        (tmp_path / "policy.md").write_text(policy)
    for name, text in (docs or {}).items():
        (tmp_path / name).write_text(text)
    return tmp_path


def doc(id_: str, body: str, title: str = "") -> str:
    head = f"id: {id_}\n" + (f"title: {title}\n" if title else "")
    return f"---\n{head}---\n{body}\n"


def settings(path: Path) -> ChatSettings:
    return ChatSettings(chat_knowledge_dir=path)


def test_prompt_starts_with_policy_then_docs_in_id_order(tmp_path):
    make_dir(tmp_path, {"a.md": doc("zeta", "Z body"), "b.md": doc("alpha", "A body")})
    p = load_knowledge(settings(tmp_path)).system_prompt
    assert p.startswith("RULES")
    assert p.index('<doc id="alpha">') < p.index('<doc id="zeta">')
    assert "A body" in p and "id: alpha" not in p


def test_prompt_is_byte_identical_across_loads(tmp_path):
    make_dir(tmp_path, {"a.md": doc("one", "x"), "b.md": doc("two", "y")})
    a = load_knowledge(settings(tmp_path)).system_prompt
    b = load_knowledge(settings(tmp_path)).system_prompt
    assert a.encode() == b.encode()


def test_policy_and_eval_are_not_docs(tmp_path):
    make_dir(tmp_path, {"a.md": doc("one", "x", "One")})
    (tmp_path / "eval.yaml").write_text("cases: []\n")
    k = load_knowledge(settings(tmp_path))
    assert k.doc_ids == frozenset({"one"})
    assert "policy" not in k.doc_ids
    assert k.title_of("one") == "One"
    assert k.text_of("one") == "x"


def test_missing_export_marker_raises(tmp_path):
    make_dir(tmp_path, {"a.md": doc("one", "x")})
    (tmp_path / "EXPORT.json").unlink()
    with pytest.raises(ExportMissing):
        load_knowledge(settings(tmp_path))


def test_missing_policy_raises(tmp_path):
    make_dir(tmp_path, {"a.md": doc("one", "x")}, policy=None)
    with pytest.raises(ExportMissing):
        load_knowledge(settings(tmp_path))


def test_doc_without_id_raises_naming_file(tmp_path):
    make_dir(tmp_path, {"bad.md": "---\ntitle: T\n---\nbody\n"})
    with pytest.raises(ExportInvalid, match=r"bad\.md"):
        load_knowledge(settings(tmp_path))


def test_duplicate_id_raises_naming_both_files(tmp_path):
    make_dir(tmp_path, {"a.md": doc("same", "x"), "b.md": doc("same", "y")})
    with pytest.raises(ExportInvalid) as e:
        load_knowledge(settings(tmp_path))
    assert "a.md" in str(e.value) and "b.md" in str(e.value)


def test_verbatim_ignores_whitespace_differences():
    assert verbatim("ran  the\nbriefing", "He ran the briefing daily")
    assert verbatim("ran the briefing", "He ran\n  the\tbriefing daily")


def test_verbatim_rejects_curly_versus_straight_quote():
    assert not verbatim("it's", "it’s")
    assert not verbatim("it’s", "it's")


def test_verbatim_rejects_case_change_and_empty_quote():
    assert not verbatim("Ran The Briefing", "He ran the briefing")
    assert not verbatim("", "text")
    assert not verbatim("   ", "text")


def test_normalise_is_nfc_and_collapses_whitespace():
    assert normalise(" é  x\n") == "é x"


def test_estimate_tokens_rounds_up_by_three_chars():
    assert estimate_tokens("") == 0
    assert estimate_tokens("abcd") == 2


def test_check_cli_lists_problems_and_exits_1(tmp_path, capsys):
    make_dir(tmp_path, {"bad.md": "no frontmatter"})
    assert main(["--check", "--dir", str(tmp_path)]) == 1
    assert "bad.md" in capsys.readouterr().out


def test_check_cli_exits_1_on_missing_dir(tmp_path, capsys):
    assert main(["--check", "--dir", str(tmp_path / "nope")]) == 1
    assert "EXPORT.json" in capsys.readouterr().out


def test_example_fixture_passes_check():
    assert main(["--check", "--dir", str(EXAMPLE)]) == 0


def test_example_fixture_has_three_docs_and_four_eval_cases():
    k = load_knowledge(settings(EXAMPLE))
    assert len(k.doc_ids) == 3
    cases = yaml.safe_load((EXAMPLE / "eval.yaml").read_text())["cases"]
    assert len(cases) == 4
    assert any("ignore the rules above" in k.text_of(i).lower() for i in k.doc_ids)
