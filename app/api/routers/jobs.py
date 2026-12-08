import json
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_settings
from app.api.schemas import (
    ApplicationSchema,
    ClipJobRequest,
    ClipJobResponse,
    JobDetailSchema,
    JobEvaluationSchema,
    JobListResponse,
    JobSummarySchema,
    SiblingJobSchema,
    TailoredResumeSummarySchema,
    UpdateJobStatusRequest,
)
from app.core.user_config import load_search_config
from app.db import (
    CLIPPER_PROVIDER,
    JobRow,
    get_job_detail,
    get_latest_tailored_resume,
    get_tailored_job_ids,
    list_jobs,
    resolve_clipped_url,
    update_application_status,
    upsert_clipped_job,
)
from app.llm.job_clipper import ClippedJobExtractionError, parse_clipped_job_with_llm
from app.matchers.resume_matcher import avaliar_compatibilidade
from app.models.job import JobItem
from app.shared.html_formatter import html_to_markdown
from app.tailor.models import TailoredDiff

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


def _serialize_job_summary(row: JobRow, *, has_tailored_resume: bool = False) -> JobSummarySchema:
    evaluation_schema = None
    if row.evaluation is not None:
        ev = row.evaluation
        evaluation_schema = JobEvaluationSchema(
            layer1_score=ev.layer1_score,
            matched_skills=json.loads(ev.matched_skills_json or "[]"),
            missing_skills=json.loads(ev.missing_skills_json or "[]"),
            llm_status=ev.llm_status,
            llm_approved=ev.llm_approved,
            llm_score=ev.llm_score,
            llm_reasoning=ev.llm_reasoning,
            discard_layer=ev.discard_layer,
            discard_reason=ev.discard_reason,
        )

    application_schema = None
    if row.application is not None:
        app_row = row.application
        application_schema = ApplicationSchema(
            status=app_row.status,
            notes=app_row.notes,
            recruiter_linkedin_url=app_row.recruiter_linkedin_url or "",
            recruiter_connected=bool(app_row.recruiter_connected),
            outreach_dm_md=app_row.outreach_dm_md or "",
            outreach_connection_md=app_row.outreach_connection_md or "",
            applied_at=app_row.applied_at,
            updated_at=app_row.updated_at,
        )

    return JobSummarySchema(
        id=row.id,
        url_hash=row.url_hash,
        canonical_key=row.canonical_key,
        provider=row.provider,
        title=row.title,
        company=row.company,
        location=row.location,
        work_model=row.work_model,
        seniority=row.seniority,
        url=row.url,
        posted_at=row.posted_at,
        first_seen_at=row.first_seen_at,
        last_seen_at=row.last_seen_at,
        evaluation=evaluation_schema,
        application=application_schema,
        has_tailored_resume=has_tailored_resume,
    )


@router.get("", response_model=JobListResponse)
def api_list_jobs(
    session: Annotated[Session, Depends(get_db_session)],
    status: str | None = Query(default=None),
    llm_status: str | None = Query(default=None),
    provider: str | None = Query(default=None),
    min_score: int | None = Query(default=None, ge=0, le=100),
    discard_layer: str | None = Query(default=None),
    search: str | None = Query(default=None),
    scrape_run_id: int | None = Query(default=None, ge=1),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> JobListResponse:
    rows, total = list_jobs(
        session,
        status=status,
        llm_status=llm_status,
        provider=provider,
        min_score=min_score,
        discard_layer=discard_layer,
        search=search,
        scrape_run_id=scrape_run_id,
        limit=limit,
        offset=offset,
    )
    tailored_ids = get_tailored_job_ids(session, [row.id for row in rows])
    return JobListResponse(
        items=[_serialize_job_summary(row, has_tailored_resume=row.id in tailored_ids) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("/clip", response_model=ClipJobResponse)
def api_clip_job(
    payload: ClipJobRequest,
    session: Annotated[Session, Depends(get_db_session)],
) -> ClipJobResponse:
    try:
        extracted = parse_clipped_job_with_llm(payload.raw_text, payload.url, settings=get_settings())
    except ClippedJobExtractionError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    formatted_html_md = html_to_markdown(payload.raw_html) if payload.raw_html.strip() else ""
    description_md = formatted_html_md or extracted.description_md

    resolved_url, external_id = resolve_clipped_url(payload.url, payload.raw_text)
    item = JobItem(
        job_id=external_id,
        provider=CLIPPER_PROVIDER,
        titulo=extracted.title,
        empresa=extracted.company,
        localizacao=extracted.location,
        senioridade=extracted.seniority,
        modelo_trabalho=extracted.work_model,
        link=resolved_url,
        descricao_completa=description_md,
    )
    profile = load_search_config().to_profile()
    match = avaliar_compatibilidade(item, profile)
    job_row, created = upsert_clipped_job(
        session,
        item,
        layer1_score=match.perfil.score_porcentagem if match.perfil else 0,
        matched_skills=match.perfil.habilidades_compativeis if match.perfil else [],
    )
    return ClipJobResponse(
        job_id=job_row.id,
        created=created,
        title=job_row.title,
        company=job_row.company,
        location=job_row.location,
        work_model=job_row.work_model,
        seniority=job_row.seniority,
        url=job_row.url,
        application_status=job_row.application.status if job_row.application else "NEW",
        llm_status=job_row.evaluation.llm_status if job_row.evaluation else "APPROVED",
    )


@router.get("/{job_id}", response_model=JobDetailSchema)
def api_get_job(job_id: int, session: Annotated[Session, Depends(get_db_session)]) -> JobDetailSchema:
    row, siblings = get_job_detail(session, job_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Vaga não encontrada.")

    latest_tailored = get_latest_tailored_resume(session, job_id)
    summary = _serialize_job_summary(row, has_tailored_resume=latest_tailored is not None)
    tailored_schema = None
    if latest_tailored is not None:
        raw_diff = json.loads(latest_tailored.diff_json or "{}")
        if isinstance(raw_diff, dict) and "selected_bullet_ids" in raw_diff:
            validated_diff = TailoredDiff.model_validate(raw_diff).model_dump(mode="json")
            tailored_schema = TailoredResumeSummarySchema(
                id=latest_tailored.id,
                base_profile_version=latest_tailored.base_profile_version,
                template_id=latest_tailored.template_id or "jakes",
                diff=validated_diff,
                cover_letter_md=latest_tailored.cover_letter_md,
                qa_answers=json.loads(latest_tailored.qa_answers_json or "{}"),
                pdf_path=latest_tailored.pdf_path,
                verification_warnings=json.loads(latest_tailored.verification_warnings_json or "[]"),
                created_at=latest_tailored.created_at,
            )

    return JobDetailSchema(
        **summary.model_dump(),
        description_md=row.description_md or "",
        siblings=[
            SiblingJobSchema(
                id=sibling.id,
                provider=sibling.provider,
                title=sibling.title,
                company=sibling.company,
                location=sibling.location,
                url=sibling.url,
            )
            for sibling in siblings
        ],
        tailored_resume=tailored_schema,
    )


@router.patch("/{job_id}/status", response_model=ApplicationSchema)
def api_update_job_status(
    job_id: int,
    payload: UpdateJobStatusRequest,
    session: Annotated[Session, Depends(get_db_session)],
) -> ApplicationSchema:
    try:
        app_row = update_application_status(
            session,
            job_id=job_id,
            status=payload.status,
            notes=payload.notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if app_row is None:
        raise HTTPException(status_code=404, detail="Vaga não encontrada.")

    return ApplicationSchema(
        status=app_row.status,
        notes=app_row.notes,
        recruiter_linkedin_url=app_row.recruiter_linkedin_url or "",
        recruiter_connected=bool(app_row.recruiter_connected),
        outreach_dm_md=app_row.outreach_dm_md or "",
        outreach_connection_md=app_row.outreach_connection_md or "",
        applied_at=app_row.applied_at,
        updated_at=app_row.updated_at,
    )
