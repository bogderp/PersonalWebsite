import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.config import ChatSettings, get_settings
from app.copy import CopyError
from app.deps import Deps, build_deps
from app.jobs import start_jobs, stop_jobs
from app.router import router
from app.store import StoreError

log = logging.getLogger(__name__)


def create_app(settings: ChatSettings | None = None, deps: Deps | None = None) -> FastAPI:
    settings = settings or (deps.settings if deps else None)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        # Resolved here, not at import, so importing the module reads no environment.
        app.state.settings = cfg = settings or get_settings()
        if app.state.deps is None:
            try:
                app.state.deps = build_deps(cfg)
            except CopyError, StoreError:
                # Routes and status then answer unavailable instead of the service dying.
                log.exception("chat deps failed to load")
        jobs = start_jobs(app.state.deps) if app.state.deps else []
        try:
            yield
        finally:
            await stop_jobs(jobs)
            flush = getattr(getattr(app.state.deps, "recorder", None), "flush", None)
            if flush:
                flush()

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    app.state.settings = settings
    app.state.deps = deps
    app.include_router(router)
    return app


app = create_app()
