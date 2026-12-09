from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

from app.config import Settings

router = APIRouter()


class StatusResponse(BaseModel):
    status: Literal["ok"]
    version: str
    env: Literal["local", "dev", "prod"]
    started_at: datetime
    uptime_seconds: int


@router.get("/api/status")
def get_status(request: Request, response: Response) -> StatusResponse:
    settings: Settings = request.app.state.settings
    started_at: datetime = request.app.state.started_at
    response.headers["Cache-Control"] = "no-store"
    return StatusResponse(
        status="ok",
        version=settings.git_sha,
        env=settings.site_env,
        started_at=started_at,
        uptime_seconds=int((datetime.now(UTC) - started_at).total_seconds()),
    )
