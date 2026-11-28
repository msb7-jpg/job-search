"""Dashboard job queries and application workflow status mutations."""

from sqlalchemy import desc, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.db.orm import ApplicationRow, JobEvaluationRow, JobRow, utcnow

VALID_APPLICATION_STATUSES = frozenset(
    {
        "NEW",
        "SAVED",
        "TAILORING",
        "READY_TO_APPLY",
        "APPLIED",
        "INTERVIEWING",
        "OFFER",
        "REJECTED",
        "IGNORED",
    }
)


class InvalidApplicationStatusError(ValueError):
    """Raised when an unknown application workflow status is requested."""

    def __init__(self, status: str) -> None:
        super().__init__(f"Status inválido: {status}")


def list_jobs(
    session: Session,
    *,
    status: str | None = None,
    llm_status: str | None = None,
    provider: str | None = None,
    min_score: int | None = None,
    discard_layer: str | None = None,
    search: str | None = None,
    scrape_run_id: int | None = None,
    limit: int = 100,
    offset: int = 0,
) -> tuple[list[JobRow], int]:
    """Query paginated and filtered jobs for the dashboard API."""
    base_stmt = (
        select(JobRow)
        .outerjoin(JobEvaluationRow, JobEvaluationRow.job_id == JobRow.id)
        .outerjoin(ApplicationRow, ApplicationRow.job_id == JobRow.id)
    )

    if status:
        statuses = [item.strip().upper() for item in status.split(",") if item.strip()]
        if statuses:
            base_stmt = base_stmt.where(ApplicationRow.status.in_(statuses))

    if llm_status:
        llm_statuses = [item.strip().upper() for item in llm_status.split(",") if item.strip()]
        if llm_statuses:
            base_stmt = base_stmt.where(JobEvaluationRow.llm_status.in_(llm_statuses))

    if provider:
        base_stmt = base_stmt.where(JobRow.provider == provider.strip())

    if min_score is not None:
        base_stmt = base_stmt.where(
            func.max(func.coalesce(JobEvaluationRow.llm_score, 0), func.coalesce(JobEvaluationRow.layer1_score, 0)) >= min_score
        )

    if discard_layer:
        base_stmt = base_stmt.where(JobEvaluationRow.discard_layer.ilike(f"%{discard_layer.strip()}%"))

    if scrape_run_id is not None:
        base_stmt = base_stmt.where(JobRow.scrape_run_id == scrape_run_id)

    if search:
        term = f"%{search.strip()}%"
        base_stmt = base_stmt.where(
            or_(
                JobRow.title.ilike(term),
                JobRow.company.ilike(term),
                JobRow.location.ilike(term),
                JobRow.description_md.ilike(term),
            )
        )

    total = session.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0

    ordered_stmt = (
        base_stmt.options(joinedload(JobRow.evaluation), joinedload(JobRow.application))
        .order_by(
            desc(func.coalesce(JobEvaluationRow.llm_score, 0)),
            desc(func.coalesce(JobEvaluationRow.layer1_score, 0)),
            desc(JobRow.last_seen_at),
        )
        .offset(offset)
        .limit(limit)
    )
    rows = list(session.scalars(ordered_stmt).unique())
    return rows, int(total)


def get_job_detail(session: Session, job_id: int) -> tuple[JobRow | None, list[JobRow]]:
    """Return a job with evaluation/application and cross-provider siblings sharing canonical_key."""
    stmt = select(JobRow).options(joinedload(JobRow.evaluation), joinedload(JobRow.application)).where(JobRow.id == job_id)
    row = session.scalar(stmt)
    if row is None:
        return None, []

    siblings_stmt = select(JobRow).where(JobRow.canonical_key == row.canonical_key, JobRow.id != row.id).order_by(desc(JobRow.last_seen_at))
    siblings = list(session.scalars(siblings_stmt))
    return row, siblings


def update_application_status(
    session: Session,
    job_id: int,
    status: str,
    notes: str | None = None,
) -> ApplicationRow | None:
    """Update application workflow status and optional notes."""
    clean_status = status.strip().upper()
    if clean_status not in VALID_APPLICATION_STATUSES:
        raise InvalidApplicationStatusError(status)

    job_row = session.get(JobRow, job_id)
    if job_row is None:
        return None

    now = utcnow()
    app_row = job_row.application
    if app_row is None:
        app_row = ApplicationRow(job_id=job_row.id, status=clean_status, updated_at=now)
        session.add(app_row)
    else:
        app_row.status = clean_status
        app_row.updated_at = now

    if clean_status == "APPLIED" and app_row.applied_at is None:
        app_row.applied_at = now

    if notes is not None:
        app_row.notes = notes

    session.commit()
    session.refresh(app_row)
    return app_row


def ignore_jobs_by_company(session: Session, company_name: str) -> int:
    """Mark NEW/SAVED jobs from a newly blacklisted company as IGNORED."""
    clean = company_name.strip().lower()
    if not clean:
        return 0

    stmt = (
        select(JobRow)
        .join(ApplicationRow, ApplicationRow.job_id == JobRow.id)
        .where(
            func.lower(JobRow.company).contains(clean),
            ApplicationRow.status.in_(("NEW", "SAVED")),
        )
    )
    rows = list(session.scalars(stmt))
    now = utcnow()
    for row in rows:
        if row.application is not None:
            row.application.status = "IGNORED"
            row.application.updated_at = now
    session.commit()
    return len(rows)
