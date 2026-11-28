"""Database package public API (ORM models, engine, deduplication, repositories)."""

from app.db.dedup import KnownEvaluatedJobs, compute_canonical_key, compute_url_hash, deduplicate_job_items
from app.db.engine import create_db_engine, init_db
from app.db.ingest_repo import (
    UpsertResult,
    get_jobs_for_pdf,
    get_pending_llm_jobs,
    load_evaluated_job_keys,
    row_to_job_item,
    save_evaluation,
    upsert_scraped_jobs,
)
from app.db.jobs_repo import (
    VALID_APPLICATION_STATUSES,
    InvalidApplicationStatusError,
    get_job_detail,
    ignore_jobs_by_company,
    list_jobs,
    update_application_status,
)
from app.db.orm import ApplicationRow, Base, JobEvaluationRow, JobRow, ScrapeRunRow, TailoredResumeRow
from app.db.runs_repo import (
    ACTIVE_WORKFLOW_STATUSES,
    ActiveScrapeRunError,
    complete_scrape_run,
    count_pending_llm_jobs,
    delete_scrape_run,
    fail_scrape_run,
    get_scrape_run,
    list_scrape_runs,
    save_latest_scrape_run_logs,
)
from app.db.tailor_repo import get_latest_tailored_resume, get_tailored_job_ids

__all__ = [
    "ACTIVE_WORKFLOW_STATUSES",
    "VALID_APPLICATION_STATUSES",
    "ActiveScrapeRunError",
    "ApplicationRow",
    "Base",
    "InvalidApplicationStatusError",
    "JobEvaluationRow",
    "JobRow",
    "KnownEvaluatedJobs",
    "ScrapeRunRow",
    "TailoredResumeRow",
    "UpsertResult",
    "complete_scrape_run",
    "compute_canonical_key",
    "compute_url_hash",
    "count_pending_llm_jobs",
    "create_db_engine",
    "deduplicate_job_items",
    "delete_scrape_run",
    "fail_scrape_run",
    "get_job_detail",
    "get_jobs_for_pdf",
    "get_latest_tailored_resume",
    "get_pending_llm_jobs",
    "get_scrape_run",
    "get_tailored_job_ids",
    "ignore_jobs_by_company",
    "init_db",
    "list_jobs",
    "list_scrape_runs",
    "load_evaluated_job_keys",
    "row_to_job_item",
    "save_evaluation",
    "save_latest_scrape_run_logs",
    "update_application_status",
    "upsert_scraped_jobs",
]
