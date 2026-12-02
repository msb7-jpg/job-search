"""Scrape run history, deletion, log persistence, and pending-job counts."""

import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import case, delete, desc, func, select, update
from sqlalchemy.orm import Session, joinedload

from app.db.engine import init_db
from app.db.orm import JobEvaluationRow, JobRow, ScrapeQueryStatRow, ScrapeRunRow


@dataclass(frozen=True)
class QueryStatAggregate:
    """Aggregated yield statistics for a configured query across scrape runs."""

    target: str
    query_text: str
    avg_found: float
    total_found: int
    run_count: int


@dataclass(frozen=True)
class RunProviderStat:
    """Outcome breakdown for a single provider within a scrape run."""

    provider: str
    total_new: int
    approved: int
    llm_rejected: int
    c1_skipped: int
    pending: int


@dataclass(frozen=True)
class ScrapeRunDetails:
    """Full run details including config snapshot, query telemetry, and provider breakdown."""

    run: ScrapeRunRow
    config_snapshot: dict
    query_stats: list[ScrapeQueryStatRow]
    provider_stats: list[RunProviderStat]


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


def reconcile_orphaned_running_runs(db_path: Path) -> int:
    """Mark any leftover RUNNING scrape runs as FAILED after a process restart/reload."""
    engine = init_db(db_path)
    with Session(engine) as session:
        orphaned = list(session.scalars(select(ScrapeRunRow).where(ScrapeRunRow.status == "RUNNING")))
        if not orphaned:
            return 0
        now = datetime.now(UTC)
        for run_row in orphaned:
            run_row.status = "FAILED"
            run_row.finished_at = now
            if not run_row.error_log:
                run_row.error_log = "Run interrupted by server restart or reload."
        session.commit()
        return len(orphaned)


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


def save_scrape_query_stats(
    session: Session,
    scrape_run_id: int,
    stats: dict[tuple[str, str, str, str], tuple[int, str]],
    *,
    commit: bool = True,
) -> None:
    """Persist per-query job counts and status for a completed scrape run."""
    rows = [
        ScrapeQueryStatRow(
            scrape_run_id=scrape_run_id,
            target=target,
            provider=provider.strip(),
            query_text=query_text.strip(),
            location=location.strip(),
            jobs_found=max(0, int(jobs_found)),
            status=(status or "OK").strip().upper(),
        )
        for (target, provider, query_text, location), (jobs_found, status) in stats.items()
        if query_text.strip()
    ]
    if not rows:
        return
    session.add_all(rows)
    if commit:
        session.commit()
    else:
        session.flush()


def get_scrape_run_details(session: Session, run_id: int) -> ScrapeRunDetails | None:
    """Load run metadata, config snapshot, per-query stats, and provider outcomes for a single run."""
    run_row = session.get(ScrapeRunRow, run_id)
    if run_row is None:
        return None

    try:
        parsed_snapshot = json.loads(run_row.config_snapshot_json or "{}")
    except json.JSONDecodeError:
        parsed_snapshot = {}
    config_snapshot = parsed_snapshot if isinstance(parsed_snapshot, dict) else {}

    query_stmt = (
        select(ScrapeQueryStatRow)
        .where(ScrapeQueryStatRow.scrape_run_id == run_id)
        .order_by(ScrapeQueryStatRow.provider, ScrapeQueryStatRow.target, ScrapeQueryStatRow.id)
    )
    query_stats = list(session.scalars(query_stmt))

    provider_stmt = (
        select(
            JobRow.provider,
            func.count(JobRow.id),
            func.sum(case((JobEvaluationRow.llm_status == "APPROVED", 1), else_=0)),
            func.sum(case((JobEvaluationRow.llm_status == "REJECTED", 1), else_=0)),
            func.sum(case((JobEvaluationRow.llm_status == "SKIPPED", 1), else_=0)),
            func.sum(case((JobEvaluationRow.llm_status == "PENDING", 1), else_=0)),
        )
        .outerjoin(JobEvaluationRow, JobEvaluationRow.job_id == JobRow.id)
        .where(JobRow.scrape_run_id == run_id)
        .group_by(JobRow.provider)
        .order_by(desc(func.count(JobRow.id)), JobRow.provider)
    )
    provider_stats = [
        RunProviderStat(
            provider=str(row[0]),
            total_new=int(row[1] or 0),
            approved=int(row[2] or 0),
            llm_rejected=int(row[3] or 0),
            c1_skipped=int(row[4] or 0),
            pending=int(row[5] or 0),
        )
        for row in session.execute(provider_stmt)
    ]

    return ScrapeRunDetails(
        run=run_row,
        config_snapshot=config_snapshot,
        query_stats=query_stats,
        provider_stats=provider_stats,
    )


def get_query_stats_summary(session: Session) -> list[QueryStatAggregate]:
    """Return overall average per run, total jobs found, and distinct run count grouped by (target, query_text)."""
    run_totals = (
        select(
            ScrapeQueryStatRow.target.label("target"),
            ScrapeQueryStatRow.query_text.label("query_text"),
            ScrapeQueryStatRow.scrape_run_id.label("run_id"),
            func.sum(ScrapeQueryStatRow.jobs_found).label("run_found"),
        )
        .where(ScrapeQueryStatRow.target.in_(("jobs", "ats", "inhire")))
        .group_by(ScrapeQueryStatRow.target, ScrapeQueryStatRow.query_text, ScrapeQueryStatRow.scrape_run_id)
        .subquery()
    )
    stmt = (
        select(
            run_totals.c.target,
            run_totals.c.query_text,
            func.avg(run_totals.c.run_found),
            func.sum(run_totals.c.run_found),
            func.count(run_totals.c.run_id),
        )
        .group_by(run_totals.c.target, run_totals.c.query_text)
        .order_by(run_totals.c.target, run_totals.c.query_text)
    )
    return [
        QueryStatAggregate(
            target=str(row[0]),
            query_text=str(row[1]),
            avg_found=round(float(row[2] or 0.0), 1),
            total_found=int(row[3] or 0),
            run_count=int(row[4] or 0),
        )
        for row in session.execute(stmt)
    ]
