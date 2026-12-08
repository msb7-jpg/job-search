"""Thin FastAPI router for recruiter outreach tracking and LLM DM drafting."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_settings
from app.api.schemas import (
    ApplicationSchema,
    GenerateOutreachDmRequest,
    GenerateOutreachDmResponse,
    UpdateRecruiterRequest,
)
from app.db import ApplicationRow
from app.outreach.repository import get_job_for_outreach, save_outreach_dm, update_recruiter_info
from app.outreach.service import (
    OutreachGenerationError,
    extract_recruiter_name_from_url,
    generate_outreach_dm,
)

router = APIRouter(prefix="/api/jobs", tags=["outreach"])


def _serialize_application(app_row: ApplicationRow) -> ApplicationSchema:
    return ApplicationSchema(
        status=app_row.status,
        notes=app_row.notes,
        recruiter_linkedin_url=app_row.recruiter_linkedin_url,
        recruiter_connected=bool(app_row.recruiter_connected),
        outreach_dm_md=app_row.outreach_dm_md,
        outreach_connection_md=app_row.outreach_connection_md,
        applied_at=app_row.applied_at,
        updated_at=app_row.updated_at,
    )


@router.patch("/{job_id}/recruiter", response_model=ApplicationSchema)
def api_update_recruiter(
    job_id: int,
    payload: UpdateRecruiterRequest,
    session: Annotated[Session, Depends(get_db_session)],
) -> ApplicationSchema:
    app_row = update_recruiter_info(
        session,
        job_id=job_id,
        recruiter_linkedin_url=payload.recruiter_linkedin_url,
        recruiter_connected=payload.recruiter_connected,
        outreach_dm_md=payload.outreach_dm_md,
        outreach_connection_md=payload.outreach_connection_md,
    )
    if app_row is None:
        raise HTTPException(status_code=404, detail="Vaga não encontrada.")

    return _serialize_application(app_row)


@router.post("/{job_id}/outreach-dm", response_model=GenerateOutreachDmResponse)
def api_generate_outreach_dm(
    job_id: int,
    session: Annotated[Session, Depends(get_db_session)],
    payload: GenerateOutreachDmRequest | None = None,
) -> GenerateOutreachDmResponse:
    job_row = get_job_for_outreach(session, job_id)
    if job_row is None:
        raise HTTPException(status_code=404, detail="Vaga não encontrada.")

    request_data = payload or GenerateOutreachDmRequest()
    existing_url = job_row.application.recruiter_linkedin_url if job_row.application else ""
    recruiter_url = (
        request_data.recruiter_linkedin_url if request_data.recruiter_linkedin_url is not None else (existing_url or "")
    ).strip()

    try:
        generated_text = generate_outreach_dm(
            job_title=job_row.title,
            company=job_row.company,
            description_md=job_row.description_md or "",
            recruiter_linkedin_url=recruiter_url,
            message_type=request_data.message_type,
            custom_instructions=request_data.custom_instructions,
            settings=get_settings(),
        )
    except OutreachGenerationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    app_row = save_outreach_dm(
        session,
        job_id=job_id,
        dm_text=generated_text,
        message_type=request_data.message_type,
        recruiter_linkedin_url=recruiter_url,
    )
    return GenerateOutreachDmResponse(
        job_id=job_id,
        message_type=request_data.message_type,
        outreach_dm_md=app_row.outreach_dm_md if app_row else (generated_text if request_data.message_type == "dm" else ""),
        outreach_connection_md=app_row.outreach_connection_md
        if app_row
        else (generated_text if request_data.message_type == "connection" else ""),
        recruiter_linkedin_url=app_row.recruiter_linkedin_url if app_row else recruiter_url,
        recruiter_name=extract_recruiter_name_from_url(recruiter_url),
    )
