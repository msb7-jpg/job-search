"""Tailored resume and standalone cover letter persistence queries."""

import json

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.db.orm import TailoredResumeRow


def get_latest_tailored_resume(session: Session, job_id: int) -> TailoredResumeRow | None:
    """Return the most recent tailored resume row for a job, if any."""
    stmt = select(TailoredResumeRow).where(TailoredResumeRow.job_id == job_id).order_by(desc(TailoredResumeRow.id)).limit(1)
    return session.scalar(stmt)


def get_tailored_job_ids(session: Session, job_ids: list[int]) -> set[int]:
    """Return the subset of job_ids that have a rendered tailored resume PDF."""
    if not job_ids:
        return set()
    stmt = (
        select(TailoredResumeRow.job_id)
        .where(
            TailoredResumeRow.job_id.in_(job_ids),
            TailoredResumeRow.pdf_path.is_not(None),
            TailoredResumeRow.pdf_path != "",
        )
        .distinct()
    )
    return set(session.scalars(stmt))


def save_cover_letter(
    session: Session,
    *,
    job_id: int,
    cover_letter_md: str,
    profile_version: str = "v1",
) -> TailoredResumeRow:
    """Persist standalone cover letter text without touching or re-rendering any resume PDF."""
    latest = get_latest_tailored_resume(session, job_id)
    if latest is None:
        latest = TailoredResumeRow(
            job_id=job_id,
            base_profile_version=profile_version,
            diff_json="{}",
            cover_letter_md=cover_letter_md,
            pdf_path=None,
        )
        session.add(latest)
    else:
        latest.cover_letter_md = cover_letter_md
        try:
            raw_diff = json.loads(latest.diff_json or "{}")
        except json.JSONDecodeError:
            raw_diff = {}
        if isinstance(raw_diff, dict) and "selected_bullet_ids" in raw_diff:
            raw_diff["cover_letter_md"] = cover_letter_md
            latest.diff_json = json.dumps(raw_diff, ensure_ascii=False)

    session.commit()
    session.refresh(latest)
    return latest


def save_email_draft(
    session: Session,
    *,
    job_id: int,
    email_subject: str,
    email_body_md: str,
    profile_version: str = "v1",
) -> TailoredResumeRow:
    """Persist standalone email draft subject and body without touching cover_letter_md or resume PDF."""
    latest = get_latest_tailored_resume(session, job_id)
    if latest is None:
        latest = TailoredResumeRow(
            job_id=job_id,
            base_profile_version=profile_version,
            diff_json="{}",
            cover_letter_md="",
            email_subject=email_subject,
            email_body_md=email_body_md,
            pdf_path=None,
        )
        session.add(latest)
    else:
        latest.email_subject = email_subject
        latest.email_body_md = email_body_md

    session.commit()
    session.refresh(latest)
    return latest
