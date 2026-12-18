"""Live repro for empty answers: logs model event order and stop_reason, then a full turn.

python scripts/repro_empty_answer.py "question" [--turn]   (needs ANTHROPIC_API_KEY)
"""

import asyncio
import json
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app.deps  # noqa: E402
from app.config import ChatSettings  # noqa: E402
from app.copy import load_copy  # noqa: E402
from app.deps import build_deps  # noqa: E402
from app.knowledge import load_knowledge  # noqa: E402
from app.model import AnthropicClient, Finished, ModelRequest, TextDelta, ToolCall  # noqa: E402
from app.turn import run_turn  # noqa: E402

KNOWLEDGE = Path("/private/tmp/mp/career-knowledge/public")
COPY = Path(__file__).resolve().parents[2] / "content" / "example"
# The private export has no ask-agent.yaml next to it; the example copy is enough for a turn.
app.deps.load_copy = lambda _dir: load_copy(COPY)


async def model_layer(settings: ChatSettings, question: str) -> None:
    system = load_knowledge(settings).system_prompt
    req = ModelRequest(
        system, [{"role": "user", "content": question}], settings.chat_chat_max_tokens
    )
    order, chars = [], 0
    async for ev in AnthropicClient(settings).stream(req):
        if isinstance(ev, TextDelta):
            chars += len(ev.text)
            if not order or order[-1] != "text":
                order.append("text")
        elif isinstance(ev, ToolCall):
            order.append(f"tool:{ev.name}")
        elif isinstance(ev, Finished):
            order.append(f"finished:{ev.stop_reason}")
            print(json.dumps({"usage": vars(ev.usage)}))
    print(json.dumps({"layer": "model", "order": order, "text_chars": chars}))


async def full_turn(settings: ChatSettings, question: str) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        s = settings.model_copy(update={"data_dir": Path(tmp)})
        deps = build_deps(s, AnthropicClient(s))
        cid = deps.limits.start_conversation("repro", time.time(), 1)
        text, order = "", []
        async for ev in run_turn(
            deps, conversation_id=cid, message=question, website="", elapsed=60_000, visitor="repro"
        ):
            order.append(ev.name)
            if ev.name == "text":
                text += ev.data["delta"]
        print(json.dumps({"layer": "turn", "events": order, "answer_chars": len(text)}))
        print(json.dumps({"answer_head": text[:200]}))


async def main() -> None:
    settings = ChatSettings()
    settings.chat_knowledge_dir = KNOWLEDGE
    question = sys.argv[1]
    await (full_turn if "--turn" in sys.argv else model_layer)(settings, question)


asyncio.run(main())
