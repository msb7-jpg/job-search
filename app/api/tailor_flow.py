"""Helpers de execução e persistência de tailoring compartilhados entre rotas síncronas e SSE."""

import json
from pathlib import Path

from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.user_config import UserSearchConfig
from app.db import JobRow, TailoredResumeRow, get_latest_tailored_resume, update_application_status
from app.models.profile import MasterProfile
from app.tailor.models import ProgressCallback, TailoredDiff
from app.tailor.renderer import render_tailored_resume_pdf
from app.tailor.scoring import compute_ats_breakdown
from app.tailor.service import generate_tailored_diff


def generate_and_render_tailor(
    *,
    job_id: int,
    job_title: str,
    job_company: str,
    job_description_md: str,
    template_id: str,
    search_config: UserSearchConfig,
    profile: MasterProfile,
    settings: Settings,
    custom_instructions: str = "",
    on_progress: ProgressCallback | None = None,
) -> tuple[TailoredDiff, list[dict], Path, int]:
    diff, warnings = generate_tailored_diff(
        profile=profile,
        job_title=job_title,
        company=job_company,
        description_md=job_description_md,
        custom_instructions=custom_instructions,
        settings=settings,
        on_progress=on_progress,
    )
    if on_progress is not None:
        on_progress("rendering_pdf", "active", "Rendering tailored PDF & computing final ATS score")
    pdf_path, page_count, overflow_warning = render_tailored_resume_pdf(
        job_id=job_id,
        profile=profile,
        diff=diff,
        template_id=template_id,
        page_size=search_config.resume_page_size,
    )
    if overflow_warning is not None:
        warnings.append(overflow_warning)
    diff.ats_breakdown = compute_ats_breakdown(
        profile=profile,
        diff=diff,
        job_title=job_title,
        description_md=job_description_md,
        page_count=page_count,
        warnings=warnings,
    )
    return diff, [warning.model_dump(mode="json") for warning in warnings], pdf_path, page_count


def persist_tailor_row(
    *,
    session: Session,
    job_row: JobRow,
    profile: MasterProfile,
    template_id: str,
    diff: TailoredDiff,
    warnings_dicts: list[dict],
    pdf_path: Path,
) -> TailoredResumeRow:
    existing_row = get_latest_tailored_resume(session, job_row.id)
    cover_letter_md = existing_row.cover_letter_md if existing_row is not None else ""
    email_subject = existing_row.email_subject if existing_row is not None else ""
    email_body_md = existing_row.email_body_md if existing_row is not None else ""
    if cover_letter_md and not diff.cover_letter_md:
        diff.cover_letter_md = cover_letter_md
    row = TailoredResumeRow(
        job_id=job_row.id,
        base_profile_version=profile.version,
        template_id=template_id,
        diff_json=json.dumps(diff.model_dump(mode="json"), ensure_ascii=False),
        cover_letter_md=cover_letter_md,
        email_subject=email_subject,
        email_body_md=email_body_md,
        qa_answers_json=json.dumps(profile.qa_vault, ensure_ascii=False),
        pdf_path=str(pdf_path),
        verification_warnings_json=json.dumps(warnings_dicts, ensure_ascii=False),
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    if job_row.application and job_row.application.status == "SAVED":
        update_application_status(session, job_id=job_row.id, status="TAILORING")
    return row
