# Proposal

## Why

Rejection audit logs are currently global and unlinked from individual scrape runs, making it impossible to inspect or delete a specific run's rejected jobs. Additionally, clicking "Ignore" on a job hides it from the Triage Inbox without explaining what happened or providing a way to view and restore ignored jobs.

## What Changes

- Associate scraped jobs with the `scrape_runs` record that first discovered them (`JobRow.scrape_run_id` nullable FK).
- Add `scrape_run_id` filtering to `GET /api/jobs` and a `DELETE /api/runs/{run_id}` endpoint that deletes the run along with its rejected or `NEW` (untriaged) jobs while preserving `SAVED`, `TAILORING`, `READY_TO_APPLY`, `APPLIED`, `INTERVIEWING`, and `OFFER` jobs.
- **BREAKING**: Remove the top-level `Audit Log` tab (`RejectionAuditPage`) from the main navigation bar and replace it with a `...` row actions menu on `Recent Scrape Runs` (`ScrapeRunsTable`) featuring **View Audit Log** (a dialog listing that run's rejected jobs with Rescue and Blacklist actions) and **Delete Run** (with confirmation).
- Add a `New` / `Ignored` view toggle in `TriageInboxPage` (`TriageToolbar`) so users can inspect and restore `IGNORED` jobs, and update the Ignore toast/tooltip to clarify that ignored jobs are hidden from `New` and skipped in future scrapes.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `persistence-and-dedup`: Track `scrape_run_id` on `JobRow` and support run-scoped deletion that preserves triaged/active applications.
- `dashboard-api`: Support `scrape_run_id` filtering on `GET /api/jobs` and add `DELETE /api/runs/{run_id}`.
- `dashboard-ui`: Remove top-level `Audit Log` tab, add run-scoped Audit Log dialog and Delete Run action in `ScrapeRunsTable`, and add `Ignored` job inspection/restoration in `TriageInboxPage`.

## Impact

- Backend: `app/db.py`, `app/pipeline.py`, `app/api/routers/runs.py`, `app/api/routers/jobs.py`, `app/api/schemas.py`, `tests/`.
- Frontend: `web/src/App.tsx`, `web/src/lib/constants.ts`, `web/src/api/queries.ts`, `web/src/api/mutations.ts`, `web/src/features/scraper/`, `web/src/features/triage/`, removal of `web/src/features/rejections/RejectionAuditPage.tsx`.
- Docs: `docs/ARCHITECTURE.md` (schema/endpoint notes if needed).
