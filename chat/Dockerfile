# Build context is the repo root.
FROM ghcr.io/astral-sh/uv:python3.15-trixie-slim AS build
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=0
WORKDIR /app
COPY chat/pyproject.toml chat/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev --no-install-project
COPY chat/app ./app
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev
# Private files (spoilers) stay out: an rm in the final stage would still ship them in a lower layer.
ARG CONTENT_SET=example
COPY content/${CONTENT_SET}/ /content/
RUN rm -f /content/*.private.yaml

FROM python:3.15-slim-trixie
ARG CONTENT_SET=example
ARG GIT_SHA=dev
ENV PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1 GIT_SHA=${GIT_SHA}
RUN groupadd --system --gid 999 app \
    && useradd --system --uid 999 --gid app --no-create-home app \
    && mkdir /data && chown app:app /data
WORKDIR /app
COPY --from=build /app /app
COPY --from=build /content/ /app/content/
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/chat/status', timeout=2)"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
