# Proposal

Created: 2026-11-28T18:29:00-03:00

## Why

The Settings -> Search Queries editor currently uses raw multiline `<Textarea>` fields whose `onChange` handler strips trailing empty lines (`splitLines().filter(Boolean)`), preventing `Enter` from breaking lines when adding a new query. In addition, the `QueryProbeDialog` modal overflows horizontally beyond its container (`assets/query-probe-overflow.bmp`), and users have no visibility into how many jobs each configured query actually returns across past scrape runs or any direct way to test or delete an individual query from the list.

## What Changes

- **Structured Search Queries UI**: Replace the 3 raw `<Textarea>` editors in `SearchQueriesSection` (`queries_jobs`, `queries_ats`, `termos_cargo_inhire`) with structured per-query rows, an inline add-query input (`Enter` or `+ Add`), and a `...` row action menu (`Test query`, `Edit`, `Delete`).
- **Query Probe Dialog Overflow Fix & Pre-fill Support**: Fix CSS Grid / container overflow in `QueryProbeDialog` and `QueryProbeResults` (`min-w-0`, `overflow-x-hidden`, `max-h-[85vh] overflow-y-auto`), and allow opening the dialog pre-filled with a specific `target` and `query` from any row's `... -> Test query` action.
- **Per-Query Run Telemetry**: Add a `scrape_query_stats` SQLite table linked to `scrape_runs` (`ON DELETE CASCADE`) to record how many jobs each query/term found in each run, and expose `GET /api/config/query-stats` returning overall average (`avg_found`), `total_found`, and `run_count` per `(target, query_text)`.
- **Query Yield Badges**: Display each query's overall average yield (`~N/run` or `—` when unrun) on the Settings row, with a hover tooltip showing `Total: X jobs across Y runs`.

## Capabilities

### New Capabilities

- `settings-search-queries`: Structured management of search queries in Settings (add, inline edit, delete via `...` menu, per-query dry-run probe launch, and historical per-query yield metrics from scrape runs) plus overflow-safe `QueryProbeDialog`.

### Modified Capabilities

<!-- None: existing specs are job-deduplication and resume-templates -->

## Impact

- **Database / ORM**: `app/db/orm.py`, `app/db/engine.py` (additive migration for `scrape_query_stats` table), `app/db/runs_repo.py` (or new `query_stats_repo.py`).
- **Providers & Pipeline**: `app/providers/linkedin/provider.py`, `app/providers/gupy/provider.py`, `app/providers/inhire/provider.py`, `app/providers/ciandt/provider.py`, `app/providers/fullstack/provider.py`, `app/pipeline.py` (or run recorder) to persist per-query counts per `scrape_run_id`.
- **API & Types**: `app/api/routers/config.py`, `app/api/schemas.py`, `web/src/api/openapi.d.ts` (`make gen-api-types`).
- **Frontend**: `web/src/features/settings/components/SearchQueriesSection.tsx`, `QueryProbeDialog.tsx`, `QueryProbeResults.tsx`, new row/group helper component(s), `web/src/api/config.ts` (or `probe.ts`), `web/src/types/`.
- **Docs & Tests**: `docs/FLOWS.md`, `docs/ARCHITECTURE.md`, backend unit/API tests, and frontend E2E/unit tests.
