# Spec Delta

## ADDED Requirements

### Requirement: Run-Scoped Job Lineage
`JobRow` MUST store an optional `scrape_run_id` foreign key referencing `scrape_runs.id` (`ON DELETE SET NULL`), populated when `upsert_scraped_jobs()` inserts a new job during a scrape run.

#### Scenario: New jobs record their originating scrape run
- **WHEN** `run_pipeline()` creates a `ScrapeRunRow` and calls `upsert_scraped_jobs()`
- **THEN** newly inserted `JobRow` records store `scrape_run_id = run_row.id`

### Requirement: Selective Run Deletion
Deleting a scrape run MUST delete the `ScrapeRunRow` and all associated jobs that are rejected (`llm_status` in `REJECTED`, `SKIPPED`) or untriaged (`application.status == 'NEW'`), while preserving jobs with active workflow statuses (`SAVED`, `TAILORING`, `READY_TO_APPLY`, `APPLIED`, `INTERVIEWING`, `OFFER`) by setting `scrape_run_id` to `NULL`.

#### Scenario: Deleting a run preserves active applications
- **WHEN** `delete_scrape_run(session, run_id)` is called for a run that has both rejected/`NEW` jobs and `SAVED`/`APPLIED` jobs
- **THEN** the `ScrapeRunRow` and its rejected/`NEW` jobs are deleted, while `SAVED`/`APPLIED` jobs remain in SQLite with `scrape_run_id = NULL`
