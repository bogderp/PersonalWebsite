import pytest

from app.model import (
    Finished,
    ModelRequest,
    ProviderError,
    TextDelta,
    ToolCall,
    Usage,
    classify_error,
)
from tests.fakes import FakeModelClient

SPEND_429 = {
    "type": "error",
    "error": {
        "type": "rate_limit_error",
        "message": "spend limit",
        "details": {"error_code": "enforced_spend_limit_reached"},
    },
}


def body400(message: str) -> dict:
    return {"type": "error", "error": {"type": "invalid_request_error", "message": message}}


def test_enforced_spend_limit_429_is_spend():
    err = classify_error(429, SPEND_429, {})
    assert (err.kind, err.retry_after) == ("spend", None)


def test_workspace_limit_400_is_spend():
    msg = "You have reached your specified workspace API usage limits. Resets 2027-01-01."
    assert classify_error(400, body400(msg), {}).kind == "spend"


def test_org_limit_400_is_spend():
    msg = "You have reached your specified API usage limits. You will regain access on ..."
    assert classify_error(400, body400(msg), {}).kind == "spend"


def test_spend_429_wins_over_retry_after_header():
    assert classify_error(429, SPEND_429, {"retry-after": "5"}).kind == "spend"


def test_plain_429_is_rate_with_retry_after():
    err = classify_error(429, {}, {"retry-after": "7"})
    assert (err.kind, err.retry_after) == ("rate", 7)


def test_plain_429_with_bad_or_missing_retry_after():
    assert classify_error(429, {}, {}).retry_after is None
    assert classify_error(429, {}, {"retry-after": "soon"}).retry_after is None


@pytest.mark.parametrize("status", [500, 502, 503, 529, 0])
def test_5xx_and_connection_errors_are_unavailable(status):
    assert classify_error(status, {}, {}).kind == "unavailable"


def test_other_400_is_unavailable_and_junk_bodies_do_not_raise():
    assert classify_error(400, body400("bad request"), {}).kind == "unavailable"
    assert classify_error(400, {"error": "oops"}, {}).kind == "unavailable"
    assert classify_error(429, {"error": {"details": "x"}}, {}).kind == "rate"


def test_provider_error_carries_kind():
    err = ProviderError("rate", 3)
    assert (err.kind, err.retry_after) == ("rate", 3)


async def test_fake_client_replays_script_and_records_requests():
    usage = Usage(input=1, cache_write=0, cache_read=0, output=2)
    boom = ProviderError("unavailable")
    fake = FakeModelClient(
        [
            [
                TextDelta("hi"),
                ToolCall("show_sources", {"doc_ids": []}),
                Finished(usage, "end_turn"),
            ],
            [TextDelta("part"), boom],
        ]
    )
    req = ModelRequest(system="s", messages=[{"role": "user", "content": "q"}], max_tokens=600)
    first = [e async for e in fake.stream(req)]
    assert first[0] == TextDelta("hi") and first[-1] == Finished(usage, "end_turn")
    seen = []
    with pytest.raises(ProviderError) as info:
        async for e in fake.stream(req):
            seen.append(e)
    assert seen == [TextDelta("part")] and info.value is boom
    assert fake.requests == [req, req]
    assert await fake.count_tokens("s") > 0


def test_empty_key_leaves_the_sdk_free_to_use_federation(monkeypatch):
    from app.config import ChatSettings
    from app.model import AnthropicClient

    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    client = AnthropicClient(ChatSettings(anthropic_api_key=""))
    assert client._client.api_key is None
