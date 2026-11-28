"""Tailored resume persistence queries."""

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.db.orm import TailoredResumeRow


def get_latest_tailored_resume(session: Session, job_id: int) -> TailoredResumeRow | None:
    """Return the most recent tailored resume for a job, if any."""
    stmt = select(TailoredResumeRow).where(TailoredResumeRow.job_id == job_id).order_by(desc(TailoredResumeRow.id)).limit(1)
    return session.scalar(stmt)


def get_tailored_job_ids(session: Session, job_ids: list[int]) -> set[int]:
    """Return the subset of job_ids that have at least one tailored resume."""
    if not job_ids:
        return set()
    stmt = select(TailoredResumeRow.job_id).where(TailoredResumeRow.job_id.in_(job_ids)).distinct()
    return set(session.scalars(stmt))
