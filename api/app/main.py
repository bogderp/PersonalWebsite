import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import FastAPI

from app import contact, status
from app.config import Settings
from app.mailer import SmtpMailer
from app.ratelimit import RateLimiter
from app.sky import router as sky_router
from app.sky.hub import Hub


def create_app() -> FastAPI:
    settings = Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.started_at = datetime.now(UTC)
        app.state.limiter = RateLimiter(
            settings.data_dir / "contact.sqlite3", settings.contact_daily_cap
        )
        app.state.sky = Hub(settings)
        ticker = asyncio.create_task(app.state.sky.run())
        try:
            yield
        finally:
            ticker.cancel()

    app = FastAPI(
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.mailer = SmtpMailer(settings) if settings.smtp_configured else None
    app.include_router(status.router)
    app.include_router(contact.router)
    app.include_router(sky_router.router)
    return app


app = create_app()
