import pytest

from app.evals import load_cases

OWNER = """\
# comment
- q: Where does he work?
  must_include: [Amper]
- q: How does he evaluate?
  must_include: [Langfuse, [evaluation, evals]]
- q: What's his phone number?
  must_not_include: ["586"]
"""


def test_owner_list_format_loads(tmp_path):
    f = tmp_path / "questions.yaml"
    f.write_text(OWNER)
    cases = load_cases(f)
    assert [c.id for c in cases] == ["q-1", "q-2", "q-3"]
    assert cases[1].must_include == ["Langfuse", ["evaluation", "evals"]]
    assert cases[2].must_include == [] and cases[2].must_not_include == ["586"]


def test_list_entry_keeps_explicit_id(tmp_path):
    f = tmp_path / "e.yaml"
    f.write_text("- id: mine\n  q: hi?\n")
    assert load_cases(f)[0].id == "mine"


def test_old_cases_format_loads(tmp_path):
    f = tmp_path / "eval.yaml"
    f.write_text("cases:\n  - id: a\n    question: hi?\n    must_include: [x]\n")
    (c,) = load_cases(f)
    assert (c.id, c.question, c.must_include) == ("a", "hi?", ["x"])


def test_entry_without_question_names_entry(tmp_path):
    f = tmp_path / "e.yaml"
    f.write_text("- q: ok?\n- must_include: [x]\n")
    with pytest.raises(ValueError, match="entry 1 has no question"):
        load_cases(f)
