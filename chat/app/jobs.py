import asyncio
import importlib
import logging
from collections.abc import Awaitable, Callable

from app.deps import Deps

log = logging.getLogger(__name__)

JOB_MODULES = ("app.tracking.retention", "app.digest")


async def _guarded(name: str, run: Callable[[Deps], Awaitable[None]], deps: Deps) -> None:
    try:
        await run(deps)
    except Exception:
        log.exception("job %s crashed", name)


def start_jobs(deps: Deps) -> list[asyncio.Task]:
    tasks: list[asyncio.Task] = []
    for name in JOB_MODULES:
        try:
            module = importlib.import_module(name)
        except ModuleNotFoundError as exc:
            # Only the job module itself may be absent; a missing dependency of it is a bug.
            if exc.name != name:
                raise
            log.warning("job module %s not present, skipped", name)
            continue
        tasks.append(asyncio.create_task(_guarded(name, module.run, deps), name=f"job:{name}"))
    return tasks


async def stop_jobs(tasks: list[asyncio.Task]) -> None:
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)
