from dataclasses import dataclass

CONTACT_REASONS = ("hire", "collaborate", "unanswered", "direct")

# Byte-identical on every call (prompt cache); chat/tests/golden/tools.json pins it.
TOOLS: list[dict] = [
    {
        "name": "show_sources",
        "description": (
            "Name the documents your answer is based on. Call this first, before writing any "
            "answer text, with the id of every document you rely on. Use only ids from the "
            "knowledge export."
        ),
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {"doc_ids": {"type": "array", "items": {"type": "string"}}},
            "required": ["doc_ids"],
            "additionalProperties": False,
        },
    },
    {
        "name": "offer_contact",
        "description": (
            "Offer the visitor a button to contact the site owner. Call it before the answer "
            "text when the visitor wants to hire or work with him, or the knowledge cannot "
            "answer the question, or they ask for him directly."
        ),
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {"reason": {"type": "string", "enum": list(CONTACT_REASONS)}},
            "required": ["reason"],
            "additionalProperties": False,
        },
    },
]


@dataclass(frozen=True)
class SourcesCall:
    doc_ids: tuple[str, ...]


@dataclass(frozen=True)
class ContactCall:
    reason: str


def validate_tool_call(
    name: object, args: object, known_ids: frozenset[str]
) -> SourcesCall | ContactCall | None:
    """Model output is untrusted even under strict mode; never raises."""
    if not isinstance(args, dict):
        return None
    if name == "show_sources":
        raw = args.get("doc_ids")
        if not isinstance(raw, list):
            return None
        ids = tuple(dict.fromkeys(i for i in raw if isinstance(i, str) and i in known_ids))
        return SourcesCall(ids) if ids else None
    if name == "offer_contact":
        reason = args.get("reason")
        if isinstance(reason, str) and reason in CONTACT_REASONS:
            return ContactCall(reason)
    return None
