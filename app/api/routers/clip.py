"""FastAPI router for manual job pasting, previewing advisory AI insights, and clipping."""

import json
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_settings
from app.api.schemas import ClipJobPreviewResponse, ClipJobRequest, ClipJobResponse
from app.db import CLIPPER_PROVIDER, MANUAL_PASTE_PROVIDER, resolve_clipped_url, upsert_clipped_job
from app.llm.job_clipper import ClippedJobExtractionError
from app.matchers.clip_insights import analyze_clipped_job
from app.models.enums import SeniorityEnum, WorkModelEnum
from app.models.job import JobItem

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


def _safe_work_model(raw_value: str) -> WorkModelEnum:
    try:
        return WorkModelEnum(raw_value)
    except ValueError:
        return WorkModelEnum.NAO_ESPECIFICADO


def _safe_seniority(raw_value: str) -> SeniorityEnum:
    try:
        return SeniorityEnum(raw_value)
    except ValueError:
        return SeniorityEnum.NAO_ESPECIFICADO


@router.post("/clip/preview", response_model=ClipJobPreviewResponse)
def api_preview_clipped_job(payload: ClipJobRequest) -> ClipJobPreviewResponse:
    """Stateless preview extracting job metadata and advisory AI insights without DB writes."""
    try:
        analysis = analyze_clipped_job(
            payload.raw_text,
            payload.url,
            payload.raw_html,
            settings=get_settings(),
        )
    except ClippedJobExtractionError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    extracted = analysis.extracted
    return ClipJobPreviewResponse(
        title=extracted.title,
        company=extracted.company,
        location=extracted.location,
        work_model=extracted.work_model.value,
        seniority=extracted.seniority.value,
        url=payload.url.strip(),
        application_email=extracted.application_email,
        compensation_summary=extracted.compensation_summary,
        description_md=analysis.description_md,
        layer1_score=analysis.layer1_score,
        llm_score=analysis.llm_score,
        llm_status=analysis.llm_status,
        llm_approved=analysis.llm_approved,
        llm_reasoning=analysis.llm_reasoning,
        matched_skills=analysis.matched_skills,
        missing_skills=analysis.missing_skills,
    )


@router.post("/clip", response_model=ClipJobResponse)
def api_clip_job(
    payload: ClipJobRequest,
    session: Annotated[Session, Depends(get_db_session)],
) -> ClipJobResponse:
    """Persist a manually pasted or Chrome-clipped job with advisory AI insights."""
    if payload.pre_extracted is not None:
        preview = payload.pre_extracted
    else:
        try:
            analysis = analyze_clipped_job(
                payload.raw_text,
                payload.url,
                payload.raw_html,
                settings=get_settings(),
            )
        except ClippedJobExtractionError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

        extracted = analysis.extracted
        preview = ClipJobPreviewResponse(
            title=extracted.title,
            company=extracted.company,
            location=extracted.location,
            work_model=extracted.work_model.value,
            seniority=extracted.seniority.value,
            url=payload.url.strip(),
            application_email=extracted.application_email,
            compensation_summary=extracted.compensation_summary,
            description_md=analysis.description_md,
            layer1_score=analysis.layer1_score,
            llm_score=analysis.llm_score,
            llm_status=analysis.llm_status,
            llm_approved=analysis.llm_approved,
            llm_reasoning=analysis.llm_reasoning,
            matched_skills=analysis.matched_skills,
            missing_skills=analysis.missing_skills,
        )

    effective_url = (preview.url or payload.url).strip()
    resolved_url, external_id = resolve_clipped_url(effective_url, payload.raw_text)
    provider = MANUAL_PASTE_PROVIDER if payload.source == "web" else CLIPPER_PROVIDER

    item = JobItem(
        job_id=external_id,
        provider=provider,
        titulo=preview.title.strip() or "Untitled Role",
        empresa=preview.company.strip() or "N/A",
        localizacao=preview.location.strip() or "Remote",
        senioridade=_safe_seniority(preview.seniority),
        modelo_trabalho=_safe_work_model(preview.work_model),
        link=resolved_url,
        descricao_completa=preview.description_md,
    )
    job_row, created = upsert_clipped_job(
        session,
        item,
        layer1_score=preview.layer1_score,
        matched_skills=preview.matched_skills,
        missing_skills=preview.missing_skills,
        llm_score=preview.llm_score,
        llm_reasoning=preview.llm_reasoning,
        llm_status=preview.llm_status,
        llm_approved=preview.llm_approved,
        application_email=preview.application_email.strip()[:255],
        compensation_summary=preview.compensation_summary.strip()[:255],
        initial_status=payload.initial_status,
    )
    ev = job_row.evaluation
    return ClipJobResponse(
        job_id=job_row.id,
        created=created,
        title=job_row.title,
        company=job_row.company,
        location=job_row.location,
        work_model=job_row.work_model,
        seniority=job_row.seniority,
        url=job_row.url,
        application_email=job_row.application_email or "",
        compensation_summary=job_row.compensation_summary or "",
        application_status=job_row.application.status if job_row.application else payload.initial_status,
        llm_status=ev.llm_status if ev else "APPROVED",
        layer1_score=ev.layer1_score if ev else 0,
        llm_score=ev.llm_score if ev else 0,
        llm_reasoning=ev.llm_reasoning if ev else "",
        matched_skills=json.loads(ev.matched_skills_json or "[]") if ev else [],
        missing_skills=json.loads(ev.missing_skills_json or "[]") if ev else [],
    )
