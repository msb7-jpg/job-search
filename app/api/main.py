import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.api.routers import clip, config, cover_letter, jobs, outreach, profile, runs, tailor
from app.core.config import PROJECT_ROOT, settings as default_settings
from app.core.logging import log_context, logger, request_id_var
from app.db import reconcile_orphaned_running_runs

WEB_DIST_DIR = PROJECT_ROOT / "web" / "dist"


def _register_observability(app: FastAPI) -> None:
    """Attach request-ID correlation, access logging, and centralized exception handling."""

    @app.middleware("http")
    async def request_context_middleware(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        req_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
        request.state.request_id = req_id
        started = time.perf_counter()
        status_code = 500
        with log_context(request_id=req_id):
            try:
                response = await call_next(request)
                status_code = response.status_code
                response.headers["X-Request-ID"] = req_id
            finally:
                duration_ms = round((time.perf_counter() - started) * 1000, 2)
                if not request.url.path.startswith("/assets/"):
                    logger.info(
                        f"{request.method} {request.url.path} -> {status_code} ({duration_ms}ms)",
                        extra={
                            "event": "http_request",
                            "method": request.method,
                            "path": request.url.path,
                            "status_code": status_code,
                            "duration_ms": duration_ms,
                        },
                    )
            return response

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, _exc: Exception) -> JSONResponse:
        req_id = request_id_var.get() or getattr(request.state, "request_id", None) or uuid.uuid4().hex[:12]
        logger.exception(
            f"Unhandled exception on {request.method} {request.url.path}",
            extra={
                "event": "unhandled_exception",
                "request_id": req_id,
                "method": request.method,
                "path": request.url.path,
                "status_code": 500,
            },
        )
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error", "request_id": req_id},
            headers={"X-Request-ID": req_id},
        )


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    reconciled = reconcile_orphaned_running_runs(default_settings.database_path)
    if reconciled:
        logger.warning(
            f"Marked {reconciled} orphaned RUNNING scrape run(s) as FAILED after startup.",
            extra={"event": "reconcile_orphaned_runs", "count": reconciled},
        )
    yield


def create_app() -> FastAPI:
    app = FastAPI(
        title="Job Search Command Center",
        version="0.2.0",
        description="Local-first API for job triage, tracking, dynamic config, and AI resume tailoring.",
        lifespan=_lifespan,
    )

    _register_observability(app)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
        ],
        allow_origin_regex=r"^chrome-extension://.*$",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(clip.router)
    app.include_router(jobs.router)
    app.include_router(outreach.router)
    app.include_router(runs.router)
    app.include_router(config.router)
    app.include_router(profile.router)
    app.include_router(tailor.router)
    app.include_router(tailor.templates_router)
    app.include_router(cover_letter.router)

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/health/ready")
    def health_ready(session: Annotated[Session, Depends(get_db_session)]) -> JSONResponse:
        try:
            session.execute(text("SELECT 1"))
        except Exception as exc:
            logger.warning(f"Readiness check failed: {type(exc).__name__}", extra={"event": "health_ready", "status": "error"})
            return JSONResponse(status_code=503, content={"status": "unavailable", "database": "error"})
        return JSONResponse(status_code=200, content={"status": "ok", "database": "ok"})

    if WEB_DIST_DIR.exists() and (WEB_DIST_DIR / "index.html").exists():
        assets_dir = WEB_DIST_DIR / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

        @app.get("/{full_path:path}")
        def serve_spa(full_path: str) -> FileResponse:
            target = WEB_DIST_DIR / full_path
            if full_path and target.exists() and target.is_file():
                return FileResponse(target)
            return FileResponse(WEB_DIST_DIR / "index.html")

    return app


app = create_app()
