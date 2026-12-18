from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Literal, Protocol

import anthropic

from app.config import ChatSettings
from app.tools import TOOLS
from app.usage import Usage

__all__ = [
    "AnthropicClient",
    "Finished",
    "ModelClient",
    "ModelEvent",
    "ModelRequest",
    "ProviderError",
    "TextDelta",
    "ToolCall",
    "Usage",
    "classify_error",
]

SPEND_PHRASES = (
    "reached your specified workspace api usage limits",
    "reached your specified api usage limits",
)


@dataclass(frozen=True)
class ModelRequest:
    system: str
    messages: list[dict]
    max_tokens: int
    tool_choice: dict | None = None


@dataclass(frozen=True)
class TextDelta:
    text: str


@dataclass(frozen=True)
class ToolCall:
    name: str
    input: object
    id: str = ""


@dataclass(frozen=True)
class Finished:
    usage: Usage
    stop_reason: str


ModelEvent = TextDelta | ToolCall | Finished


class ProviderError(Exception):
    def __init__(
        self, kind: Literal["spend", "rate", "unavailable"], retry_after: int | None = None
    ) -> None:
        super().__init__(kind)
        self.kind = kind
        self.retry_after = retry_after


class ModelClient(Protocol):
    def stream(self, req: ModelRequest) -> AsyncIterator[ModelEvent]: ...

    async def count_tokens(self, system: str) -> int: ...


def _error_obj(body: object) -> dict:
    err = body.get("error") if isinstance(body, dict) else None
    return err if isinstance(err, dict) else {}


def classify_error(status: int, body: object, headers: dict[str, str]) -> ProviderError:
    err = _error_obj(body)
    details = err.get("details")
    code = details.get("error_code") if isinstance(details, dict) else None
    message = err.get("message")
    text = message.lower() if isinstance(message, str) else ""
    if code == "enforced_spend_limit_reached":
        return ProviderError("spend")
    if status == 400 and any(p in text for p in SPEND_PHRASES):
        return ProviderError("spend")
    if status == 429:
        try:
            retry = int(headers.get("retry-after", ""))
        except ValueError:
            retry = None
        return ProviderError("rate", retry)
    return ProviderError("unavailable")


class AnthropicClient:
    def __init__(self, settings: ChatSettings) -> None:
        self._model = settings.chat_model
        self._effort = settings.chat_effort
        # The SDK treats "" as a credential, which blocks workload identity federation (CI eval).
        self._client = anthropic.AsyncAnthropic(
            api_key=settings.anthropic_api_key or None, max_retries=settings.chat_sdk_max_retries
        )

    @staticmethod
    def _system(system: str) -> list[dict]:
        return [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}]

    async def stream(self, req: ModelRequest) -> AsyncIterator[ModelEvent]:
        kwargs: dict = {
            "model": self._model,
            "max_tokens": req.max_tokens,
            "system": self._system(req.system),
            "messages": req.messages,
            "tools": TOOLS,
            "output_config": {"effort": self._effort},
        }
        if req.tool_choice is not None:
            kwargs["tool_choice"] = req.tool_choice
        try:
            async with self._client.messages.stream(**kwargs) as stream:
                async for event in stream:
                    if event.type == "text":
                        yield TextDelta(event.text)
                    elif (
                        event.type == "content_block_stop"
                        and event.content_block.type == "tool_use"
                    ):
                        block = event.content_block
                        yield ToolCall(block.name, block.input, block.id)
                final = await stream.get_final_message()
        except anthropic.APIStatusError as exc:
            headers = {k.lower(): v for k, v in exc.response.headers.items()}
            raise classify_error(exc.status_code, exc.body, headers) from exc
        except anthropic.APIError as exc:
            raise ProviderError("unavailable") from exc
        u = final.usage
        yield Finished(
            Usage(
                input=u.input_tokens,
                cache_write=u.cache_creation_input_tokens or 0,
                cache_read=u.cache_read_input_tokens or 0,
                output=u.output_tokens,
            ),
            str(final.stop_reason),
        )

    async def count_tokens(self, system: str) -> int:
        try:
            res = await self._client.messages.count_tokens(
                model=self._model,
                system=self._system(system),
                tools=TOOLS,
                messages=[{"role": "user", "content": "x"}],
            )
        except anthropic.APIStatusError as exc:
            headers = {k.lower(): v for k, v in exc.response.headers.items()}
            raise classify_error(exc.status_code, exc.body, headers) from exc
        except anthropic.APIError as exc:
            raise ProviderError("unavailable") from exc
        return res.input_tokens
