import asyncio
import json
import queue
import threading
from collections.abc import AsyncGenerator, Callable, Generator
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from fastapi.responses import StreamingResponse
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from app.core.config import Settings, settings as default_settings
from app.db import init_db

SSE_HEADERS = {
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}


@dataclass(frozen=True, slots=True)
class _StreamResult[T]:
    value: T


def format_sse_event(event: str, data: object) -> str:
    """Formata um evento Server-Sent Events (SSE) com payload JSON."""
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _error_sse_from_exc(exc: Exception) -> str:
    return format_sse_event("error", {"detail": str(exc), "status_code": getattr(exc, "status_code", 500)})


def stream_worker_sse[T](
    worker: Callable[[Callable[[str, str, str], None]], T],
    on_complete: Callable[[T, Callable[[str, str, str], None]], object],
) -> StreamingResponse:
    """Executa uma tarefa síncrona em thread dedicada e transmite eventos SSE (`stage`, `complete`, `error`)."""
    event_queue: queue.Queue[str | _StreamResult[T] | None] = queue.Queue()

    def _emit_to_queue(stage: str, status: str, message: str) -> None:
        event_queue.put(format_sse_event("stage", {"stage": stage, "status": status, "message": message}))

    def _run() -> None:
        try:
            event_queue.put(_StreamResult(worker(_emit_to_queue)))
        except Exception as exc:
            event_queue.put(_error_sse_from_exc(exc))
        finally:
            event_queue.put(None)

    threading.Thread(target=_run, daemon=True).start()

    async def _event_stream() -> AsyncGenerator[str]:
        direct_events: list[str] = []

        def _emit_direct(stage: str, status: str, message: str) -> None:
            direct_events.append(format_sse_event("stage", {"stage": stage, "status": status, "message": message}))

        while (item := await asyncio.to_thread(event_queue.get)) is not None:
            if isinstance(item, str):
                yield item
                continue
            try:
                payload = on_complete(item.value, _emit_direct)
            except Exception as exc:
                yield _error_sse_from_exc(exc)
                continue
            for chunk in direct_events:
                yield chunk
            yield format_sse_event("complete", payload)

    return StreamingResponse(_event_stream(), media_type="text/event-stream", headers=SSE_HEADERS)


@lru_cache(maxsize=4)
def _get_engine_for_path(db_path_str: str) -> Engine:
    return init_db(Path(db_path_str))


def get_settings() -> Settings:
    return default_settings


def get_db_session() -> Generator[Session]:
    cfg = get_settings()
    engine = _get_engine_for_path(str(cfg.database_path))
    with Session(engine) as session:
        yield session
