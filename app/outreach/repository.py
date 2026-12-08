"""SQLAlchemy repository helpers for recruiter outreach fields on ApplicationRow."""

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.db import ApplicationRow, JobRow


def _utcnow() -> datetime:
    return datetime.now(UTC)


def get_job_for_outreach(session: Session, job_id: int) -> JobRow | None:
    """Return a JobRow by primary key for outreach operations, or None if missing."""
    return session.get(JobRow, job_id)


def _get_or_create_application(session: Session, job_id: int) -> ApplicationRow | None:
    job_row = session.get(JobRow, job_id)
    if job_row is None:
        return None

    app_row = job_row.application
    if app_row is None:
        app_row = ApplicationRow(job_id=job_row.id, status="NEW", updated_at=_utcnow())
        session.add(app_row)
    return app_row


def update_recruiter_info(
    session: Session,
    job_id: int,
    recruiter_linkedin_url: str | None = None,
    recruiter_connected: bool | None = None,
    outreach_dm_md: str | None = None,
    outreach_connection_md: str | None = None,
) -> ApplicationRow | None:
    """Persist recruiter LinkedIn URL, connection status, and optional DM/connection drafts for a job."""
    app_row = _get_or_create_application(session, job_id)
    if app_row is None:
        return None

    if recruiter_linkedin_url is not None:
        app_row.recruiter_linkedin_url = recruiter_linkedin_url.strip()
    if recruiter_connected is not None:
        app_row.recruiter_connected = recruiter_connected
    if outreach_dm_md is not None:
        app_row.outreach_dm_md = outreach_dm_md
    if outreach_connection_md is not None:
        app_row.outreach_connection_md = outreach_connection_md

    app_row.updated_at = _utcnow()
    session.commit()
    session.refresh(app_row)
    return app_row


def save_outreach_dm(
    session: Session,
    job_id: int,
    dm_text: str,
    *,
    message_type: str = "dm",
    recruiter_linkedin_url: str | None = None,
) -> ApplicationRow | None:
    """Persist a generated or edited outreach message (DM or connection note) on ApplicationRow."""
    app_row = _get_or_create_application(session, job_id)
    if app_row is None:
        return None

    if recruiter_linkedin_url is not None:
        app_row.recruiter_linkedin_url = recruiter_linkedin_url.strip()
    if message_type == "connection":
        app_row.outreach_connection_md = dm_text
    else:
        app_row.outreach_dm_md = dm_text
    app_row.updated_at = _utcnow()
    session.commit()
    session.refresh(app_row)
    return app_row
