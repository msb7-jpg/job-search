from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_settings
from app.api.schemas import (
    BlacklistCompanyRequest,
    BlacklistCompanyResponse,
    ProbeQueryRequest,
    ProbeQueryResponse,
    ProbeQuerySampleSchema,
    QueryStatItemSchema,
    QueryStatsResponse,
)
from app.core.user_config import (
    UserSearchConfig,
    add_company_to_blacklist,
    load_search_config,
    save_search_config,
)
from app.db import get_query_stats_summary, ignore_jobs_by_company
from app.providers.probe import (
    PROBE_COOLDOWN_SECONDS,
    ProbeCooldownError,
    ProbeUpstreamError,
    probe_single_query,
)
from app.tailor.template_registry import get_resume_template

router = APIRouter(prefix="/api/config", tags=["config"])

_VALID_QUERY_TARGETS: dict[str, Literal["jobs", "ats", "inhire"]] = {
    "jobs": "jobs",
    "ats": "ats",
    "inhire": "inhire",
}


@router.get("/query-stats", response_model=QueryStatsResponse)
def api_get_query_stats(
    session: Annotated[Session, Depends(get_db_session)],
) -> QueryStatsResponse:
    rows = get_query_stats_summary(session)
    stats: list[QueryStatItemSchema] = []
    for row in rows:
        target = _VALID_QUERY_TARGETS.get(row.target)
        if target is None:
            continue
        stats.append(
            QueryStatItemSchema(
                target=target,
                query_text=row.query_text,
                avg_found=row.avg_found,
                total_found=row.total_found,
                run_count=row.run_count,
            )
        )
    return QueryStatsResponse(stats=stats)


@router.get("", response_model=UserSearchConfig)
def api_get_config() -> UserSearchConfig:
    return load_search_config()


@router.put("", response_model=UserSearchConfig)
def api_update_config(payload: UserSearchConfig) -> UserSearchConfig:
    try:
        spec = get_resume_template(payload.default_resume_template)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    payload.default_resume_template = spec.id
    return save_search_config(payload)


@router.post("/blacklist", response_model=BlacklistCompanyResponse)
def api_blacklist_company(
    payload: BlacklistCompanyRequest,
    session: Annotated[Session, Depends(get_db_session)],
) -> BlacklistCompanyResponse:
    updated = add_company_to_blacklist(payload.company_name)
    ignored = 0
    if payload.ignore_existing:
        ignored = ignore_jobs_by_company(session, payload.company_name)
    return BlacklistCompanyResponse(
        blacklisted_companies=updated.blacklisted_companies,
        ignored_jobs_count=ignored,
    )


@router.post("/probe-query", response_model=ProbeQueryResponse)
def api_probe_query(payload: ProbeQueryRequest) -> ProbeQueryResponse:
    if not payload.query.strip():
        raise HTTPException(status_code=422, detail="Query must not be empty.")

    settings = get_settings()
    try:
        result = probe_single_query(
            target=payload.target,
            query=payload.query,
            settings=settings,
            use_proxy=payload.use_proxy,
        )
    except ProbeCooldownError as exc:
        raise HTTPException(
            status_code=429,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc
    except ProbeUpstreamError as exc:
        status_code = 429 if exc.is_rate_limited else 502
        headers = {"Retry-After": str(PROBE_COOLDOWN_SECONDS)} if exc.is_rate_limited else None
        raise HTTPException(status_code=status_code, detail=str(exc), headers=headers) from exc

    return ProbeQueryResponse(
        target=result.target,
        provider=result.provider,
        query=result.query,
        count=result.count,
        is_truncated=result.is_truncated,
        latency_ms=result.latency_ms,
        cooldown_seconds=result.cooldown_seconds,
        samples=[
            ProbeQuerySampleSchema(
                title=sample.title,
                company=sample.company,
                location=sample.location,
                url=sample.url,
            )
            for sample in result.samples
        ],
    )
