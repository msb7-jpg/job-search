# Tasks

Created: 2026-11-28T18:31:00-03:00

## 1. Per-Query Run Telemetry (DB, Providers, & API)

- [x] 1.1 Add `ScrapeQueryStatRow` (`scrape_query_stats` table with `scrape_run_id` FK `ON DELETE CASCADE`, `target`, `query_text`, `jobs_found`, `created_at`) in `app/db/orm.py` and additive migration/index creation in `app/db/engine.py`; verify schema creation and cascade deletion via `pytest` DB tests.
- [x] 1.2 Add repository functions in `app/db/runs_repo.py` (or `query_stats_repo.py`) to bulk-insert per-query stats for a run and query aggregated `avg_found`, `total_found`, and `run_count` grouped by `(target, query_text)`, plus unit tests verifying aggregation math and empty state.
- [x] 1.3 Wire per-query stat collection into `ProviderContext` / `app/pipeline.py` and providers (`LinkedInProvider`, `GupyProvider`, `InHireProvider`, `CIandTProvider`, `FullStackProvider`), aggregating `inhire` term matches per run; verify with provider/pipeline unit tests.
- [x] 1.4 Add `GET /api/config/query-stats` endpoint and Pydantic response schema in `app/api/routers/config.py` and `app/api/schemas.py`, regenerate `web/src/api/openapi.d.ts` via `make gen-api-types`, and verify with FastAPI endpoint tests.

## 2. QueryProbeDialog Overflow Fix & Pre-fill Support

- [x] 2.1 Fix CSS Grid horizontal overflow and viewport height bounds in `QueryProbeDialog.tsx` and `QueryProbeResults.tsx` (`min-w-0` on grid/flex children, `overflow-x-hidden`, `max-h-[85vh] overflow-y-auto`) and verify long boolean queries and sample titles stay within dialog bounds.
- [x] 2.2 Add optional `initialTarget` and `initialQuery` props to `QueryProbeDialog.tsx` so opening from a query row pre-fills both fields, and update/add frontend tests covering pre-fill and reset behavior.

## 3. Structured Search Queries UI & Yield Badges

- [x] 3.1 Add `useQueryStats()` hook in `web/src/api/` and extract `QueryGroupCard.tsx` and `QueryRowItem.tsx` (< 200 lines each) with inline add-query input (`Enter` / `+ Add`, duplicate prevention), `~N/run` / `—` yield badge with hover `Tooltip` (`Total: X jobs across Y runs`), and `...` `DropdownMenu` (`Test query`, `Edit`, `Delete`).
- [x] 3.2 Refactor `SearchQueriesSection.tsx` (< 120 lines) to replace the 3 `<Textarea>` editors with `QueryGroupCard` instances and wire `... -> Test query` to open `QueryProbeDialog` pre-filled; verify unit/E2E tests for add, inline edit, delete, and probe launch.

## 4. Documentation & Final Gate

- [x] 4.1 Update `docs/FLOWS.md`, `docs/ARCHITECTURE.md`, and E2E tests to reflect `scrape_query_stats`, `GET /api/config/query-stats`, and structured query management in Settings.
- [ ] 4.2 Run `make check` and confirm all backend and frontend linters, type checks, hygiene checks, and tests exit `0`.
