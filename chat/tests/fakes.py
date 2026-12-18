from collections.abc import AsyncIterator

from app.model import ModelEvent, ModelRequest


class FakeModelClient:
    """One inner list of events per stream() call; an Exception in it is raised there."""

    def __init__(self, script: list[list[ModelEvent | Exception]], tokens: int = 10_000) -> None:
        self._script = list(script)
        self._tokens = tokens
        self.requests: list[ModelRequest] = []

    async def stream(self, req: ModelRequest) -> AsyncIterator[ModelEvent]:
        self.requests.append(req)
        if not self._script:
            raise AssertionError("FakeModelClient script exhausted")
        for item in self._script.pop(0):
            if isinstance(item, Exception):
                raise item
            yield item

    async def count_tokens(self, system: str) -> int:
        return self._tokens
