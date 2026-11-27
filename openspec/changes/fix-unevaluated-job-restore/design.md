# Design

## Context

See `proposal.md` for motivation. Currently `TriageInboxPage` queries `jobQueries.list({ status: 'NEW', llm_status: 'APPROVED' })` when viewing the `New` tab, and `list_jobs()` in `app/db.py` applies `JobEvaluationRow.llm_status.in_(llm_statuses)` strictly. Restoring an `IGNORED` job whose `llm_status` is `PENDING`, `REJECTED`, or `NULL` updates `ApplicationRow.status` to `NEW`, causing it to disappear from `Ignored` while still failing the `llm_status == 'APPROVED'` filter on `New`.

## Goals / Non-Goals

**Goals:**
- Make **Restore** work identically for all `IGNORED` jobs regardless of `llm_status` (`APPROVED`, `PENDING`, `REJECTED`, or missing evaluation).
- Keep un-restored `PENDING` and `REJECTED` jobs filtered out of the default `New` inbox.

**Non-Goals:**
- Automatically triggering an LLM evaluation on restore (users can still rejudge via Scraper Control or inspect/tailor directly).

## Decisions

- **Track manual restoration in `ApplicationRow`**: Add a `restored_at` timestamp (or `manually_restored` boolean) on `ApplicationRow` set when `update_application_status()` transitions a job from `IGNORED` to `NEW`.
  - *Alternative considered*: Removing `llm_status=APPROVED` from the `New` tab query entirely. Rejected because that would flood the `New` inbox with every `PENDING` or `REJECTED` job from scraping.
- **Filter rule in `list_jobs()`**: When `llm_status` is provided alongside `status=NEW` (or an `include_restored=True` query flag), match `or_(JobEvaluationRow.llm_status.in_(llm_statuses), ApplicationRow.restored_at.is_not(None))`.
- **UI indicator**: In `InboxList` / `JobDetailPane`, render a subtle `Pending LLM` or `LLM Rejected` badge on restored `NEW` items so the user knows why it lacks an approval score.

## Risks / Trade-offs

- **SQLite migration for existing DBs**: Adding a nullable column (`restored_at`) to `applications` requires an idempotent `ALTER TABLE` check in `app/db.py` `init_db()` so existing `jobs.db` files upgrade cleanly without manual intervention.
