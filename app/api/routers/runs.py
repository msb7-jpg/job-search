import json
import queue
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_settings
from app.api.run_manager import run_manager
from app.api.schemas import (
    DeleteRunResponse,
    RunConfigSnapshotSchema,
    RunProviderStatSchema,
    RunQueryStatSchema,
    RunsOverviewResponse,
    ScrapeRunDetailResponse,
    ScrapeRunLogsResponse,
    ScrapeRunSchema,
    TriggerRunRequest,
)
from app.db import (
    ActiveScrapeRunError,
    count_pending_llm_jobs,
    delete_scrape_run,
    get_scrape_run,
    get_scrape_run_details,
    list_scrape_runs,
)
from app.pipeline import rejudge_pending_jobs, run_pipeline
from app.providers import ProviderRegistry

router = APIRouter(prefix="/api/runs", tags=["runs"])


@router.get("", response_model=RunsOverviewResponse)
def api_list_runs(session: Annotated[Session, Depends(get_db_session)]) -> RunsOverviewResponse:
    settings = get_settings()
    runs = list_scrape_runs(session, limit=25)
    pending_count = count_pending_llm_jobs(session)
    providers = [provider.provider_name for provider in ProviderRegistry.get_active_providers(settings)]

    return RunsOverviewResponse(
        runs=[
            ScrapeRunSchema(
                id=run_row.id,
                started_at=run_row.started_at,
                finished_at=run_row.finished_at,
                status=run_row.status,
                providers=json.loads(run_row.providers_json or "[]"),
                total_fetched=run_row.total_fetched,
                total_new=run_row.total_new,
                total_approved=run_row.total_approved,
                total_rejected=run_row.total_rejected,
                error_log=run_row.error_log,
            )
            for run_row in runs
        ],
        pending_llm_count=pending_count,
        available_providers=providers,
        is_running=run_manager.is_running,
        active_run_id=run_manager.active_run_id,
    )


@router.post("/trigger")
def api_trigger_run(payload: TriggerRunRequest) -> dict[str, str]:
    settings = get_settings().model_copy()
    settings.usar_proxy = payload.use_proxy
    settings.usar_filtro_llm = payload.use_llm

    run_id = run_manager.start_run(
        kind="scrape",
        target_fn=lambda: run_pipeline(
            settings=settings,
            providers_filter=payload.providers,
            skip_pdf=True,
        ),
        db_path=settings.database_path,
    )
    if run_id is None:
        raise HTTPException(status_code=409, detail="Já existe uma execução em andamento.")
    return {"run_id": run_id, "status": "RUNNING"}


@router.post("/rejudge")
def api_trigger_rejudge() -> dict[str, str]:
    settings = get_settings().model_copy()
    run_id = run_manager.start_run(
        kind="rejudge",
        target_fn=lambda: rejudge_pending_jobs(settings=settings, skip_pdf=True),
    )
    if run_id is None:
        raise HTTPException(status_code=409, detail="Já existe uma execução em andamento.")
    return {"run_id": run_id, "status": "RUNNING"}


@router.delete("/{run_id}", response_model=DeleteRunResponse)
def api_delete_run(
    run_id: int,
    session: Annotated[Session, Depends(get_db_session)],
) -> DeleteRunResponse:
    try:
        result = delete_scrape_run(session, run_id)
    except ActiveScrapeRunError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    if result is None:
        raise HTTPException(status_code=404, detail="Execução não encontrada.")

    deleted_jobs, preserved_jobs = result
    return DeleteRunResponse(id=run_id, deleted_jobs=deleted_jobs, preserved_jobs=preserved_jobs)


@router.get("/{run_id}/details", response_model=ScrapeRunDetailResponse)
def api_get_run_details(
    run_id: int,
    session: Annotated[Session, Depends(get_db_session)],
) -> ScrapeRunDetailResponse:
    details = get_scrape_run_details(session, run_id)
    if details is None:
        raise HTTPException(status_code=404, detail="Execução não encontrada.")
    run_row = details.run
    return ScrapeRunDetailResponse(
        id=run_row.id,
        started_at=run_row.started_at,
        finished_at=run_row.finished_at,
        status=run_row.status,
        providers=json.loads(run_row.providers_json or "[]"),
        total_fetched=run_row.total_fetched,
        total_new=run_row.total_new,
        total_approved=run_row.total_approved,
        total_rejected=run_row.total_rejected,
        error_log=run_row.error_log,
        config_snapshot=RunConfigSnapshotSchema(**details.config_snapshot),
        query_stats=[
            RunQueryStatSchema(
                target=stat.target,
                provider=stat.provider,
                query_text=stat.query_text,
                location=stat.location,
                jobs_found=stat.jobs_found,
                status=stat.status,
            )
            for stat in details.query_stats
        ],
        provider_stats=[
            RunProviderStatSchema(
                provider=prov.provider,
                total_new=prov.total_new,
                approved=prov.approved,
                llm_rejected=prov.llm_rejected,
                c1_skipped=prov.c1_skipped,
                pending=prov.pending,
            )
            for prov in details.provider_stats
        ],
    )


@router.get("/{run_id}/logs", response_model=ScrapeRunLogsResponse)
def api_get_run_logs(
    run_id: int,
    session: Annotated[Session, Depends(get_db_session)],
    tail: int = Query(default=500, ge=1, le=5000),
) -> ScrapeRunLogsResponse:
    run_row = get_scrape_run(session, run_id)
    if run_row is None:
        raise HTTPException(status_code=404, detail="Execução não encontrada.")
    logs = [line for line in (run_row.logs_text).splitlines() if line][-tail:]
    return ScrapeRunLogsResponse(
        id=run_row.id,
        status=run_row.status,
        logs=logs,
        error_log=run_row.error_log,
    )


@router.get("/{run_id}/stream")
def api_stream_run_logs(run_id: str) -> StreamingResponse:
    subscription = run_manager.subscribe(run_id)
    if subscription is None:
        raise HTTPException(status_code=404, detail="Execução não encontrada.")

    snapshot, live_queue, already_finished = subscription

    def _event_generator():
        for line in snapshot:
            yield f"data: {json.dumps({'type': 'log', 'line': line})}\n\n"

        if already_finished:
            yield f"data: {json.dumps({'type': 'done'})}\n\n"
            return

        while True:
            try:
                item = live_queue.get(timeout=15.0)
            except queue.Empty:
                yield ": keepalive\n\n"
                continue
            if item is None:
                yield f"data: {json.dumps({'type': 'done'})}\n\n"
                break
            yield f"data: {json.dumps({'type': 'log', 'line': item})}\n\n"

    return StreamingResponse(_event_generator(), media_type="text/event-stream")
