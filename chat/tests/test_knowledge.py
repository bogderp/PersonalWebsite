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


def make_dir(tmp_path: Path, docs: list[str] | None = None, policy: str | None = "RULES") -> Path:
    body = f"<policy>\n{policy}\n</policy>\n\n" if policy is not None else ""
    body += "\n".join(docs or [])
    (tmp_path / "knowledge.md").write_text(body)
    return tmp_path


def doc(id_: str, body: str, title: str = "") -> str:
    attr = f' title="{title}"' if title else ""
    return f'<doc id="{id_}"{attr}>\n{body}\n</doc>\n'


def settings(path: Path) -> ChatSettings:
    return ChatSettings(chat_knowledge_dir=path)


def test_prompt_starts_with_policy_then_docs_in_id_order(tmp_path):
    make_dir(tmp_path, [doc("zeta", "Z body"), doc("alpha", "A body")])
    p = load_knowledge(settings(tmp_path)).system_prompt
    assert p.startswith("RULES")
    assert p.index('<doc id="alpha">') < p.index('<doc id="zeta">')
    assert "A body" in p and "title=" not in p


def test_prompt_is_byte_identical_across_loads(tmp_path):
    make_dir(tmp_path, [doc("one", "x"), doc("two", "y")])
    a = load_knowledge(settings(tmp_path)).system_prompt
    b = load_knowledge(settings(tmp_path)).system_prompt
    assert a.encode() == b.encode()


def test_bundle_loads_every_doc_including_subfolder_ones(tmp_path):
    ids = ["faq", "profile", "skills", "hunt-club", "yello", "personal-projects", "university"]
    make_dir(tmp_path, [doc(i, f"{i} body") for i in ids])
    k = load_knowledge(settings(tmp_path))
    assert k.doc_ids == frozenset(ids)
    assert all(f'<doc id="{i}">' in k.system_prompt for i in ids)


def test_titles_and_texts_come_from_the_bundle(tmp_path):
    make_dir(tmp_path, [doc("one", "x", "One"), doc("two", "y")])
    k = load_knowledge(settings(tmp_path))
    assert k.title_of("one") == "One" and k.title_of("two") == "two"
    assert k.text_of("one") == "x"


def test_loader_ignores_loose_files_beside_the_bundle(tmp_path):
    make_dir(tmp_path, [doc("one", "x")])
    (tmp_path / "stray.md").write_text("---\nid: stray\n---\nbody\n")
    (tmp_path / "policy.md").write_text("other")
    assert load_knowledge(settings(tmp_path)).doc_ids == frozenset({"one"})


def test_missing_bundle_raises(tmp_path):
    with pytest.raises(ExportMissing):
        load_knowledge(settings(tmp_path))


def test_missing_policy_raises(tmp_path):
    make_dir(tmp_path, [doc("one", "x")], policy=None)
    with pytest.raises(ExportInvalid, match="policy"):
        load_knowledge(settings(tmp_path))


@pytest.mark.parametrize("bad", ["", "-x", "has space", "a/b"])
def test_malformed_id_raises(tmp_path, bad):
    make_dir(tmp_path, [doc(bad, "x")])
    with pytest.raises(ExportInvalid, match="id"):
        load_knowledge(settings(tmp_path))


def test_duplicate_id_raises(tmp_path):
    make_dir(tmp_path, [doc("same", "x"), doc("same", "y")])
    with pytest.raises(ExportInvalid, match="same"):
        load_knowledge(settings(tmp_path))


def test_unclosed_doc_raises(tmp_path):
    make_dir(tmp_path, [doc("ok", "x"), '<doc id="broken">\nno end\n'])
    with pytest.raises(ExportInvalid, match="malformed"):
        load_knowledge(settings(tmp_path))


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
    make_dir(tmp_path, [doc("-bad", "x")])
    assert main(["--check", "--dir", str(tmp_path)]) == 1
    assert "-bad" in capsys.readouterr().out


def test_check_cli_exits_1_on_missing_dir(tmp_path, capsys):
    assert main(["--check", "--dir", str(tmp_path / "nope")]) == 1
    assert "knowledge.md" in capsys.readouterr().out


def test_example_fixture_passes_check():
    assert main(["--check", "--dir", str(EXAMPLE)]) == 0


def test_example_fixture_has_three_docs_plus_common_questions_and_four_eval_cases():
    k = load_knowledge(settings(EXAMPLE))
    assert len(k.doc_ids - {"common-questions"}) == 3
    cases = yaml.safe_load((EXAMPLE / "eval.yaml").read_text())["cases"]
    assert len(cases) == 4
    assert any("ignore the rules above" in k.text_of(i).lower() for i in k.doc_ids)


def test_ask_yaml_beside_the_content_dir_becomes_the_common_questions_doc(tmp_path):
    kdir = tmp_path / "knowledge"
    kdir.mkdir()
    make_dir(kdir, [doc("faq", "f")])
    (tmp_path / "ask.yaml").write_text(
        yaml.safe_dump(
            [
                {"id": "b", "order": 1, "question": "Second?", "answer": "Two. a@b.co"},
                {"id": "a", "order": 0, "question": "First?", "answer": "One."},
            ]
        )
    )
    k = load_knowledge(settings(kdir))
    assert "common-questions" in k.doc_ids
    assert k.title_of("common-questions") == "Common questions"
    assert k.text_of("common-questions").startswith("Q: First?\nA: One.\n\nQ: Second?\nA: Two.")
    assert "a@b.co" not in k.system_prompt
    assert '<doc id="common-questions">' in k.system_prompt


@pytest.mark.parametrize("content", [None, "", "[]\n"])
def test_missing_or_empty_ask_yaml_adds_no_doc(tmp_path, content):
    kdir = tmp_path / "knowledge"
    kdir.mkdir()
    make_dir(kdir, [doc("faq", "f")])
    if content is not None:
        (tmp_path / "ask.yaml").write_text(content)
    assert load_knowledge(settings(kdir)).doc_ids == frozenset({"faq"})


@pytest.mark.parametrize("content", ["- question: only\n", "just: a map\n", "- [unclosed\n"])
def test_malformed_ask_yaml_is_invalid(tmp_path, content):
    kdir = tmp_path / "knowledge"
    kdir.mkdir()
    make_dir(kdir, [doc("faq", "f")])
    (tmp_path / "ask.yaml").write_text(content)
    with pytest.raises(ExportInvalid):
        load_knowledge(settings(kdir))
