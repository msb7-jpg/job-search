"""Scrape run history, deletion, log persistence, and pending-job counts."""

import json
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import delete, desc, func, select, update
from sqlalchemy.orm import Session, joinedload

from app.db.engine import init_db
from app.db.orm import JobEvaluationRow, JobRow, ScrapeRunRow

ACTIVE_WORKFLOW_STATUSES = frozenset(
    {
        "SAVED",
        "TAILORING",
        "READY_TO_APPLY",
        "APPLIED",
        "INTERVIEWING",
        "OFFER",
    }
)


class ActiveScrapeRunError(ValueError):
    """Raised when attempting to delete a scrape run that is still RUNNING."""

    def __init__(self, run_id: int) -> None:
        super().__init__(f"Execução #{run_id} ainda está em andamento e não pode ser excluída.")


def list_scrape_runs(session: Session, limit: int = 20) -> list[ScrapeRunRow]:
    """List recent pipeline runs ordered newest-first."""
    stmt = select(ScrapeRunRow).order_by(desc(ScrapeRunRow.id)).limit(limit)
    return list(session.scalars(stmt))


def delete_scrape_run(session: Session, run_id: int) -> tuple[int, int] | None:
    """Delete a scrape run and its rejected/untriaged jobs while preserving active workflow jobs."""
    run_row = session.get(ScrapeRunRow, run_id)
    if run_row is None:
        return None
    if run_row.status == "RUNNING":
        raise ActiveScrapeRunError(run_id)

    stmt = select(JobRow).options(joinedload(JobRow.evaluation), joinedload(JobRow.application)).where(JobRow.scrape_run_id == run_id)
    linked_jobs = list(session.scalars(stmt).unique())

    delete_ids: list[int] = []
    preserve_ids: list[int] = []
    for job in linked_jobs:
        app_status = job.application.status if job.application is not None else None
        llm_status = job.evaluation.llm_status if job.evaluation is not None else None
        is_active_workflow = app_status in ACTIVE_WORKFLOW_STATUSES
        is_rejected_or_untriaged = llm_status in ("REJECTED", "SKIPPED") or app_status in (None, "NEW")

        if not is_active_workflow and is_rejected_or_untriaged:
            delete_ids.append(job.id)
        else:
            preserve_ids.append(job.id)

    for start in range(0, len(preserve_ids), 500):
        chunk = preserve_ids[start : start + 500]
        session.execute(update(JobRow).where(JobRow.id.in_(chunk)).values(scrape_run_id=None))

    for start in range(0, len(delete_ids), 500):
        chunk = delete_ids[start : start + 500]
        session.execute(delete(JobRow).where(JobRow.id.in_(chunk)))

    session.flush()
    session.delete(run_row)
    session.commit()
    return len(delete_ids), len(preserve_ids)


def get_scrape_run(session: Session, run_id: int) -> ScrapeRunRow | None:
    """Fetch a scrape run by ID."""
    return session.get(ScrapeRunRow, run_id)


def save_latest_scrape_run_logs(db_path: Path, logs_text: str) -> None:
    """Persist full log output onto the most recent ScrapeRunRow."""
    engine = init_db(db_path)
    with Session(engine) as session:
        latest = session.scalar(select(ScrapeRunRow).order_by(desc(ScrapeRunRow.id)).limit(1))
        if latest is not None:
            latest.logs_text = logs_text
            session.commit()


def count_pending_llm_jobs(session: Session) -> int:
    """Count jobs awaiting LLM evaluation (PENDING)."""
    stmt = select(func.count(JobEvaluationRow.id)).where(JobEvaluationRow.llm_status == "PENDING")
    return int(session.scalar(stmt) or 0)


def complete_scrape_run(
    session: Session,
    run_row: ScrapeRunRow,
    *,
    providers: list[str],
    total_fetched: int,
    total_new: int,
    total_approved: int,
    total_rejected: int,
    error_log: str,
) -> None:
    """Mark a ScrapeRunRow as COMPLETED with summary counters and commit."""
    run_row.finished_at, run_row.status = datetime.now(UTC), "COMPLETED"
    run_row.providers_json = json.dumps(providers, ensure_ascii=False)
    run_row.total_fetched, run_row.total_new = total_fetched, total_new
    run_row.total_approved, run_row.total_rejected = total_approved, total_rejected
    run_row.error_log = error_log
    session.commit()


def fail_scrape_run(session: Session, run_row: ScrapeRunRow, error_log: str) -> None:
    """Mark a ScrapeRunRow as FAILED with redacted error context and commit."""
    run_row.finished_at, run_row.status = datetime.now(UTC), "FAILED"
    run_row.error_log = error_log
    session.commit()
