# Design

Created: 2026-11-28T18:30:00-03:00

## Context

See `proposal.md` for motivation. Currently:
- `SearchQueriesSection.tsx` binds 3 `<Textarea>` elements to `draft.queries_jobs`, `draft.queries_ats`, and `draft.termos_cargo_inhire` using `splitLines()` on every `onChange`, which strips trailing newlines and swallows `Enter`.
- `DialogContent` (`web/src/components/ui/dialog.tsx`) uses CSS `grid`, so children without `min-w-0` expand past `sm:max-w-xl` (`assets/query-probe-overflow.bmp`).
- `ScrapeRunRow` (`app/db/orm.py`) stores only run-level totals (`total_fetched`, `total_new`, `total_approved`, `total_rejected`), with no per-query breakdown.

## Goals / Non-Goals

**Goals:**
- Provide a structured per-query editor in Settings with `Add`, `Edit`, `Delete`, and `Test query` (`...` menu).
- Persist per-query job counts for every scrape run and serve overall averages (`avg_found`, `total_found`, `run_count`) to Settings.
- Fix `QueryProbeDialog` horizontal overflow and support pre-filling `target` and `query` when launched from a row.

**Non-Goals:**
- Moving active query configuration out of `app/data/search_config.json` into SQLite.
- Tracking per-query LLM approval rates or post-dedup counts (raw `jobs_found` per run is sufficient for query health).

## Decisions

### 1. Relational `scrape_query_stats` table vs. separate `queries` entity or JSON column
- **Decision:** Add a `scrape_query_stats` table (`ScrapeQueryStatRow` in `app/db/orm.py`) with `(id, scrape_run_id FK -> scrape_runs.id ON DELETE CASCADE, target, query_text, jobs_found, created_at)` indexed on `(target, query_text)`.
- **Rationale:**
  - `UserSearchConfig` (`app/data/search_config.json`) remains the single source of truth for configured queries (per `GEMINI.md`), avoiding dual-write sync bugs between JSON and a `queries` table.
  - Normalized rows allow a single SQL `GROUP BY target, query_text` (`AVG(jobs_found)`, `SUM(jobs_found)`, `COUNT(*)`) for overall average, total, and run count, and automatically cascade-delete when a `ScrapeRunRow` is deleted.
- **Alternatives considered:** `query_stats_json` column on `scrape_runs` (requires parsing JSON from all historical runs in Python); separate `queries` entity table (creates sync complexity with `search_config.json`).

### 2. Recording per-query counts across providers
- **Decision:** Introduce a lightweight per-query telemetry collector (or return/callback on `ProviderContext`) so:
  - `LinkedInProvider` records `(target="jobs", query_text=keyword, jobs_found=len(results))` per query.
  - `GupyProvider` records `(target="ats", query_text=query, jobs_found=len(encontradas))` per query.
  - `InHireProvider`, `CIandTProvider`, and `FullStackProvider` record `(target="inhire", query_text=termo, jobs_found=matched_count)` by counting fetched jobs whose title matches each configured term (aggregating across those providers per run or summing per `(target, query_text)` within the run).
- **Rationale:** Gives accurate yield feedback for all 3 Settings query lists without changing `JobRow` or deduplication invariants.

### 3. Frontend component decomposition & file-size limits
- **Decision:** Keep `SearchQueriesSection.tsx` as a lean orchestrator (< 120 lines) and extract `QueryGroupCard.tsx` and `QueryRowItem.tsx` (< 200 lines each per `GEMINI.md` / `web/AGENTS.md`).
- **Decision:** Place all row actions (`Test query`, `Edit`, `Delete`) inside a shadcn `DropdownMenu` (`...` button on the right) and use a `Tooltip` on the `~N/run` yield badge for total + run count.

### 4. QueryProbeDialog overflow & pre-fill
- **Decision:** Add `min-w-0` to grid/flex children in `QueryProbeDialog` and `QueryProbeResults`, plus `max-h-[85vh] overflow-y-auto overflow-x-hidden` on `DialogContent` in `QueryProbeDialog`. Accept optional `initialTarget` and `initialQuery` props synced when `open` transitions to `true`.

## Risks / Trade-offs

- **Historical runs have no per-query stats** → Queries show `—` until at least one new scrape run completes after migration; tooltip clearly states "No runs recorded yet".
- **Case differences on query edits** → Store `query_text` trimmed and aggregate case-insensitively (`LOWER(query_text)`) or exact-trimmed match; exact-trimmed with lowercase lookup in UI avoids accidental collisions while keeping display clean.
- **InHire/CI&T/FullStack share `termos_cargo_inhire`** → Aggregating `jobs_found` across those 3 providers per run for `(scrape_run_id, "inhire", termo)` ensures `run_count` reflects actual pipeline runs rather than 3x inflation.
