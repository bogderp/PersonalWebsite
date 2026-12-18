import json
from pathlib import Path

import pytest

from app.tools import (
    CONTACT_REASONS,
    TOOLS,
    ContactCall,
    SourcesCall,
    validate_tool_call,
)

IDS = frozenset({"a", "b", "c"})
GOLDEN = Path(__file__).parent / "golden" / "tools.json"


def test_tools_serialise_to_golden_bytes():
    # A change here is a deliberate prompt-cache break: regenerate the golden file on purpose.
    blob = json.dumps(TOOLS, ensure_ascii=False, separators=(",", ":")) + "\n"
    assert blob.encode() == GOLDEN.read_bytes()


def test_every_tool_is_strict_flat_and_closed():
    assert [t["name"] for t in TOOLS] == ["show_sources", "offer_contact"]
    for tool in TOOLS:
        schema = tool["input_schema"]
        assert tool["strict"] is True
        assert schema["additionalProperties"] is False
        assert set(schema["required"]) == set(schema["properties"])
        for prop in schema["properties"].values():
            assert prop["type"] in {"string", "array"}
            if prop["type"] == "array":
                assert prop["items"] == {"type": "string"}
    assert tuple(TOOLS[1]["input_schema"]["properties"]["reason"]["enum"]) == CONTACT_REASONS


def test_show_sources_drops_unknown_ids_keeps_order_dedupes():
    got = validate_tool_call("show_sources", {"doc_ids": ["c", "zz", "a", "c", 7, ["a"]]}, IDS)
    assert got == SourcesCall(doc_ids=("c", "a"))


@pytest.mark.parametrize("args", [{"doc_ids": ["zz"]}, {"doc_ids": []}, {"doc_ids": "a"}, {}])
def test_show_sources_with_no_known_id_is_none(args):
    assert validate_tool_call("show_sources", args, IDS) is None


@pytest.mark.parametrize("reason", CONTACT_REASONS)
def test_offer_contact_accepts_each_reason(reason):
    assert validate_tool_call("offer_contact", {"reason": reason}, IDS) == ContactCall(reason)


@pytest.mark.parametrize("reason", ["Hire", "HIRE", " hire", "other", 1, None, ["hire"]])
def test_offer_contact_rejects_wrong_case_and_junk(reason):
    assert validate_tool_call("offer_contact", {"reason": reason}, IDS) is None


@pytest.mark.parametrize(
    ("name", "args"),
    [
        ("show_sources", None),
        ("show_sources", "a"),
        ("show_sources", ["a"]),
        ("offer_contact", 3),
        ("build_page", {"topic": "x"}),
        (None, {"doc_ids": ["a"]}),
        ("", {}),
    ],
)
def test_non_dict_args_unknown_tool_and_none_are_none(name, args):
    assert validate_tool_call(name, args, IDS) is None
