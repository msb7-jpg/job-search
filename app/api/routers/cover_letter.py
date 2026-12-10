"""Thin FastAPI router for standalone cover letter generation and editing (no PDF re-render)."""

import json
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_settings
from app.db import JobRow, get_latest_tailored_resume, save_cover_letter, save_email_draft
from app.models.profile import load_master_profile
from app.tailor.cover_letter import (
    SHORT_COVER_LETTER_MAX_CHARS,
    CoverLetterMode,
    generate_cover_letter,
    generate_email_draft,
)
from app.tailor.models import TailoredDiff
from app.tailor.service import TailorGenerationError

router = APIRouter(prefix="/api/jobs", tags=["tailor"])


class GenerateCoverLetterRequest(BaseModel):
    mode: CoverLetterMode = "standard"
    max_chars: int | None = Field(default=None, ge=100, le=2000)
    custom_instructions: str = Field(default="", max_length=500)


class PatchCoverLetterRequest(BaseModel):
    mode: CoverLetterMode = "standard"
    cover_letter_md: str = Field(default="", max_length=6000)
    email_subject: str = Field(default="", max_length=255)
    email_body_md: str = Field(default="", max_length=6000)


class CoverLetterResponse(BaseModel):
    job_id: int
    mode: CoverLetterMode = "standard"
    cover_letter_md: str
    email_subject: str = ""
    email_body_md: str = ""
    char_count: int


def _load_existing_diff(session: Session, job_id: int) -> TailoredDiff | None:
    latest = get_latest_tailored_resume(session, job_id)
    if latest is None:
        return None
    try:
        raw_diff = json.loads(latest.diff_json or "{}")
    except json.JSONDecodeError:
        return None
    if isinstance(raw_diff, dict) and "selected_bullet_ids" in raw_diff:
        return TailoredDiff.model_validate(raw_diff)
    return None


@router.post("/{job_id}/cover-letter", response_model=CoverLetterResponse)
def api_generate_cover_letter(
    job_id: int,
    payload: GenerateCoverLetterRequest,
    session: Annotated[Session, Depends(get_db_session)],
) -> CoverLetterResponse:
    job_row = session.get(JobRow, job_id)
    if job_row is None:
        raise HTTPException(status_code=404, detail="Vaga não encontrada.")

    profile = load_master_profile()
    existing_diff = _load_existing_diff(session, job_id)

    if payload.mode == "email":
        try:
            email_draft = generate_email_draft(
                profile=profile,
                job_title=job_row.title,
                company=job_row.company,
                description_md=job_row.description_md or "",
                custom_instructions=payload.custom_instructions,
                tailored_diff=existing_diff,
                settings=get_settings(),
            )
        except TailorGenerationError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

        row = save_email_draft(
            session,
            job_id=job_id,
            email_subject=email_draft.subject,
            email_body_md=email_draft.body,
            profile_version=profile.version,
        )
        return CoverLetterResponse(
            job_id=job_id,
            mode="email",
            cover_letter_md=row.cover_letter_md or "",
            email_subject=row.email_subject or "",
            email_body_md=row.email_body_md or "",
            char_count=len(row.email_body_md or ""),
        )

    effective_limit = payload.max_chars or (SHORT_COVER_LETTER_MAX_CHARS if payload.mode == "short" else None)

    try:
        generated = generate_cover_letter(
            profile=profile,
            job_title=job_row.title,
            company=job_row.company,
            description_md=job_row.description_md or "",
            mode=payload.mode,
            max_chars=effective_limit,
            custom_instructions=payload.custom_instructions,
            tailored_diff=existing_diff,
            settings=get_settings(),
        )
    except TailorGenerationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    row = save_cover_letter(
        session,
        job_id=job_id,
        cover_letter_md=generated,
        profile_version=profile.version,
    )
    return CoverLetterResponse(
        job_id=job_id,
        mode=payload.mode,
        cover_letter_md=row.cover_letter_md,
        email_subject=row.email_subject or "",
        email_body_md=row.email_body_md or "",
        char_count=len(row.cover_letter_md),
    )


@router.patch("/{job_id}/cover-letter", response_model=CoverLetterResponse)
def api_patch_cover_letter(
    job_id: int,
    payload: PatchCoverLetterRequest,
    session: Annotated[Session, Depends(get_db_session)],
) -> CoverLetterResponse:
    job_row = session.get(JobRow, job_id)
    if job_row is None:
        raise HTTPException(status_code=404, detail="Vaga não encontrada.")

    profile = load_master_profile()
    if payload.mode == "email":
        row = save_email_draft(
            session,
            job_id=job_id,
            email_subject=payload.email_subject.strip(),
            email_body_md=payload.email_body_md.strip(),
            profile_version=profile.version,
        )
        return CoverLetterResponse(
            job_id=job_id,
            mode="email",
            cover_letter_md=row.cover_letter_md or "",
            email_subject=row.email_subject or "",
            email_body_md=row.email_body_md or "",
            char_count=len(row.email_body_md or ""),
        )

    cleaned = payload.cover_letter_md.strip()
    row = save_cover_letter(
        session,
        job_id=job_id,
        cover_letter_md=cleaned,
        profile_version=profile.version,
    )
    return CoverLetterResponse(
        job_id=job_id,
        mode="short" if len(row.cover_letter_md) <= SHORT_COVER_LETTER_MAX_CHARS else "standard",
        cover_letter_md=row.cover_letter_md,
        email_subject=row.email_subject or "",
        email_body_md=row.email_body_md or "",
        char_count=len(row.cover_letter_md),
    )
