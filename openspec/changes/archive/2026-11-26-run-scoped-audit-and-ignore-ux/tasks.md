# Tasks

## 1. Persistence & Backend API

- [x] 1.1 Add `scrape_run_id` nullable FK (`ForeignKey("scrape_runs.id", ondelete="SET NULL")`) to `JobRow` and `ALTER TABLE` migration in `init_db()` in `app/db.py`; pass `scrape_run_id` from `run_pipeline()` into `upsert_scraped_jobs()`, and verify with pytest in `tests/test_db.py` (including migration on an existing DB).
- [x] 1.2 Add `scrape_run_id: int | None = None` filtering to `list_jobs()` (`app/db.py`) and `GET /api/jobs` (`app/api/routers/jobs.py`), plus `delete_scrape_run(session, run_id)` (`app/db.py`) and `DELETE /api/runs/{run_id}` (`app/api/routers/runs.py`) that deletes the run and its rejected/`NEW` jobs while preserving active applications and returning `409` if `RUNNING`; verify with FastAPI `TestClient` tests in `tests/test_api_runs.py`.
- [x] 1.3 Run `make gen-api-types` to sync `web/src/api/openapi.d.ts` and update `web/src/api/queries.ts` and `web/src/api/mutations.ts` (`useDeleteRun`, `jobQueries.list` `scrape_run_id` param); verify `bun run --cwd web tsc --noEmit`.

## 2. Run-Scoped Audit Log Dialog & Run Deletion UI

- [x] 2.1 Check shadcn `dropdown-menu` via `shadcn` MCP and install if needed (`bunx --cwd web shadcn@latest add dropdown-menu`); update `ScrapeRunsTable.tsx` to add a `...` row menu with **View Audit Log** and **Delete Run** (with confirmation), and create `web/src/features/scraper/components/RunAuditLogDialog.tsx` displaying run-scoped rejected jobs with Rescue and Blacklist actions.
- [x] 2.2 Wire `RunAuditLogDialog` and `useDeleteRun` in `ScraperControlPage.tsx` / `useScraperActions.ts`, remove `APP_TAB.REJECTIONS` and `RejectionAuditPage` from `web/src/App.tsx` and `web/src/lib/constants.ts`, and clean up unused files so `fallow` and `eslint` pass.

## 3. Ignored Jobs Inspection & Clarification

- [x] 3.1 Add a `New` / `Ignored` status toggle in `TriageToolbar.tsx` and `TriageInboxPage.tsx`, add a **Restore** action in `JobDetailPane.tsx` when viewing `IGNORED` jobs, and update the Ignore toast/tooltip to clarify that ignored jobs are hidden from `New` and skipped in future scrapes.

## 4. Verification & Docs

- [x] 4.1 Update `docs/ARCHITECTURE.md` to reflect `jobs.scrape_run_id`, `DELETE /api/runs/{run_id}`, and the run-scoped Audit Log dialog.
- [x] 4.2 Run `make check` and confirm exit code `0` with zero warnings or errors.
