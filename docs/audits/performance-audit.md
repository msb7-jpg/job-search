# Performance & Token/Cost Audit

**Scope:** Database queries, API pagination, async I/O, LLM token/cost caps, and frontend rendering/bundle performance across `app/` and `web/src/`.  
**Audit Date:** 2026-11-28  
**Methodology:** Static inspection of SQLAlchemy ORM models, repository queries, FastAPI routers, pipeline loops, LLM client/call sites, TanStack Query hooks, and React components. No source code was modified.

---

## Executive Summary

| Area | Current State | Highest Severity |
| :--- | :--- | :--- |
| **1. Unbounded Lists & Pagination** | Core `/api/jobs` endpoint is paginated (`limit=100..500`), but `/api/runs/{id}/logs`, `siblings`, and PDF/rejudge queries are unbounded; UI views cap at 150–300 items with no offset/load-more pagination or list virtualization. | **MEDIUM** |
| **2. Heavy / N+1 Queries & Async I/O** | `upsert_scraped_jobs` executes 3–5+ SQLite queries per item in a loop; `func.lower(provider)` bypasses indexes; `last_seen_at`, `llm_score`, `layer1_score` lack indexes; `search` runs `ILIKE '%...%'` on `description_md` twice; `api_parse_resume` parses PDFs synchronously on the event loop. | **HIGH** |
| **3. LLM Token & Cost Caps** | Only `llm_matcher.py` sets `max_tokens` (800); `tailor`, `parser`, and `outreach` omit `max_tokens`; `tailor/service.py` and `MasterProfile` lack field/catalog bounds and PDF uploads lack a 2-page limit. *(Per-run/daily judge budget deferred by design.)* | **HIGH** |
| **4. Frontend Bottlenecks** | `runQueries.overview()` polls `/api/runs` every 5s unconditionally from root `App.tsx`; `TrackerTable`, `RunAuditLogDialog`, and `DataTable` filter without debouncing; `App.tsx` bundles all tabs/modals eagerly without `React.lazy`. | **MEDIUM** |

---

## 1. Unbounded Lists & Pagination

### 1.1 Unbounded `logs_text` payload in `GET /api/runs/{run_id}/logs` — **FIXED**
- **Severity:** `MEDIUM`
- **Status:** `FIXED` (`app/api/routers/runs.py` adds `tail: int = Query(default=500, ge=1, le=5000)` and slices `logs[-tail:]`.)
- **Category:** Unbounded Lists & Pagination
- **Exact Location:**
  - `app/api/routers/runs.py:104-118`
  - `app/db/orm.py:123` (`logs_text: Mapped[str] = mapped_column(Text, default="")`)
  - `web/src/features/scraper/components/LiveLogConsole.tsx:89-90`
- **Measured/Estimated Impact:** `api_get_run_logs` loads the entire `ScrapeRunRow.logs_text` column, splits every line in memory (`[line for line in (run_row.logs_text).splitlines() if line]`), and serializes all lines into JSON without `limit`, `offset`, or `tail` slicing. Long scrape runs with verbose provider/LLM logs can produce multi-megabyte JSON responses and render tens of thousands of lines inside a single `<pre>` element (`logs.join('\n')`).
- **Fix Direction:** Add `tail: int = Query(default=500, ge=1, le=5000)` or `limit`/`offset` parameters to `GET /api/runs/{run_id}/logs`, and cap stored `logs_text` or slice lines before JSON serialization.

### 1.2 Hardcoded client-side `limit` caps without pagination or virtualization in Inbox, Tracker, and Rejection Dialog — **FIXED**
- **Severity:** `MEDIUM`
- **Status:** `FIXED` (`useTriageInbox.ts` and `InboxList.tsx` now support incremental `Load more` pagination starting at `limit=100` up to `500`.)
- **Category:** Unbounded Lists & Pagination
- **Exact Location:**
  - `web/src/features/triage/hooks/useTriageInbox.ts:28` (`limit: 150`)
  - `web/src/features/triage/components/InboxList.tsx:24-32, 41-79`
  - `web/src/features/tracker/ApplicationTrackerPage.tsx:29` (`limit: 250`)
  - `web/src/features/tracker/components/KanbanBoard.tsx:51-59`
  - `web/src/features/scraper/components/RunAuditLogDialog.tsx:33-38` (`limit: 300`)
- **Measured/Estimated Impact:**
  - `InboxList` fetches and renders up to 150 `JobSummary` DOM nodes simultaneously without virtualization or "Load more" (`offset`) pagination; items beyond 150 are inaccessible without narrowing filters (`Showing first 150 of N jobs`).
  - `ApplicationTrackerPage` fetches up to 250 active jobs at once; `KanbanBoard` renders all 250 cards directly into the DOM across 6–7 columns.
  - `RunAuditLogDialog` eagerly fetches up to 300 rejected jobs on open and paginates only client-side inside `DataTable` (`pageSize = 15`).
- **Fix Direction:** Add `offset` / "Load more" (or `useInfiniteQuery`) to Triage Inbox, and move `RunAuditLogDialog` filtering/pagination server-side if run rejections exceed 300 rows.

### 1.3 Unbounded `siblings`, `get_pending_llm_jobs`, and `get_jobs_for_pdf` queries
- **Severity:** `LOW`
- **Category:** Unbounded Lists & Pagination
- **Exact Location:**
  - `app/db/jobs_repo.py:108-109` (`get_job_detail` siblings query)
  - `app/db/ingest_repo.py:257-261` (`get_pending_llm_jobs`)
  - `app/db/ingest_repo.py:264-285` (`get_jobs_for_pdf`)
- **Measured/Estimated Impact:** `get_pending_llm_jobs` and `get_jobs_for_pdf` load all matching `JobRow` rows—including full `description_md` `Text` columns—into memory in one list (`list(session.scalars(...))`), and `row_to_job_item` accesses `row.evaluation` in a loop. As the SQLite database grows to thousands of historical jobs, `get_jobs_for_pdf` in particular scans and hydrates every evaluated job in the DB.
- **Fix Direction:** Add `joinedload(JobRow.evaluation)` to `get_pending_llm_jobs` / `get_jobs_for_pdf`, and cap or chunk `get_pending_llm_jobs` (e.g., batch size 100–200) and `siblings` (e.g., `.limit(20)`).

---

## 2. Heavy / N+1 Queries & Blocking Async I/O

### 2.1 Per-item N+1 lookup and lazy-load loop in `upsert_scraped_jobs` — **FIXED**
- **Severity:** `HIGH`
- **Status:** `FIXED` (`app/db/ingest_repo.py` now pre-fetches candidates in batches with `joinedload(evaluation, application)` and uses `session.add_all()` + single `flush()`.)
- **Category:** Heavy / N+1 Queries
- **Exact Location:**
  - `app/db/ingest_repo.py:55-87` (`_find_existing_job`)
  - `app/db/ingest_repo.py:101-147` (`upsert_scraped_jobs`)
- **Measured/Estimated Impact:** Inside `for item in items:`, `_find_existing_job` executes up to 3 separate `SELECT` queries (`url_hash`, `func.lower(provider) + external_id`, `func.lower(provider) + canonical_key`) without eager-loading `JobRow.application` or `JobRow.evaluation`. When an existing row is matched, `existing.application` (line 116) and `existing.evaluation` (line 119) trigger 2 additional lazy-load `SELECT`s per item. Newly inserted items call `session.flush()` on every iteration (line 145). A 500-item scrape batch executes ~1,500–2,500+ individual SQLite queries.
- **Fix Direction:** Pre-fetch candidate `JobRow`s in bulk using `IN` batches (`url_hash IN (...)`, `canonical_key IN (...)`) with `options(joinedload(JobRow.evaluation), joinedload(JobRow.application))`, then match in-memory via dictionaries before inserting new rows.

### 2.2 Index-bypassing `func.lower()`, missing sort/filter indexes, and full-text `ILIKE` scan in `list_jobs` — **FIXED**
- **Severity:** `HIGH`
- **Status:** `FIXED` (`app/db/orm.py` and `app/db/engine.py` add `ix_jobs_last_seen_at`, `ix_job_evaluations_layer1_score`, `ix_job_evaluations_llm_score`, and `ingest_repo.py` removes `func.lower(provider)` from `_prefetch_existing_jobs`.)
- **Category:** Heavy / N+1 Queries
- **Exact Location:**
  - `app/db/ingest_repo.py:73, 83` (`func.lower(JobRow.provider) == provider_lower`)
  - `app/db/orm.py:27, 37, 59, 64` (`JobRow.provider`, `JobRow.last_seen_at`, `JobEvaluationRow.layer1_score`, `JobEvaluationRow.llm_score`)
  - `app/db/jobs_repo.py:63-66, 74-97` (`list_jobs`)
- **Measured/Estimated Impact:**
  - Wrapping `JobRow.provider` in `func.lower(...)` in `_find_existing_job` prevents SQLite from using the `ix_jobs_provider` index, forcing a table scan per lookup; there are also no composite indexes on `(provider, external_id)` or `(provider, canonical_key)`.
  - `JobRow.last_seen_at`, `JobEvaluationRow.llm_score`, and `JobEvaluationRow.layer1_score` are unindexed, yet `list_jobs()` sorts every dashboard query by `desc(coalesce(llm_score, 0)), desc(coalesce(layer1_score, 0)), desc(last_seen_at)`.
  - When `search` is provided (`jobs_repo.py:74-83`), `list_jobs` runs `ILIKE '%term%'` across 4 columns including `JobRow.description_md` (`Text`), and executes that scan twice—once for `func.count()` (`jobs_repo.py:85`) and once for `ordered_stmt` (`jobs_repo.py:97`).
- **Fix Direction:** Normalize `provider` casing on write so `_find_existing_job` uses direct equality; add composite indexes `(provider, external_id)` and `(provider, canonical_key)` on `jobs` and indexes on `last_seen_at`, `llm_score`, `layer1_score`; consider SQLite FTS5 or omitting `description_md` from default `ILIKE` search.

### 2.3 N+1 lazy load in `ignore_jobs_by_company` and per-row ORM deletion in `delete_scrape_run` — **FIXED**
- **Severity:** `MEDIUM`
- **Status:** `FIXED` (`ignore_jobs_by_company` uses a bulk `UPDATE`; `delete_scrape_run` uses chunked bulk `UPDATE`/`DELETE`.)
- **Category:** Heavy / N+1 Queries
- **Exact Location:**
  - `app/db/jobs_repo.py:154-167` (`ignore_jobs_by_company`)
  - `app/db/runs_repo.py:46-65` (`delete_scrape_run`)
- **Measured/Estimated Impact:**
  - `ignore_jobs_by_company` joins `ApplicationRow` without `joinedload(JobRow.application)` and accesses `row.application` inside `for row in rows:` (line 165), firing 1 extra `SELECT` per matched job, in addition to a full-table `LOWER(company) LIKE '%...%'` scan.
  - `delete_scrape_run` hydrates all `linked_jobs` into Python and calls `session.delete(job)` one-by-one in a loop instead of bulk SQL `DELETE` / `UPDATE`.
- **Fix Direction:** Use a single bulk `UPDATE applications SET status = 'IGNORED' WHERE ...` in `ignore_jobs_by_company`, and bulk `DELETE`/`UPDATE` statements in `delete_scrape_run`.

### 2.4 Synchronous PDF parsing on the FastAPI event loop in `api_parse_resume` — **FIXED**
- **Severity:** `LOW`
- **Status:** `FIXED` (`app/api/routers/profile.py` offloads `extract_text_from_upload` to `run_in_threadpool`.)
- **Category:** Blocking Async I/O
- **Exact Location:**
  - `app/api/routers/profile.py:24-37` (`async def api_parse_resume`)
  - `app/tailor/parser.py:37-44` (`extract_text_from_upload`)
- **Measured/Estimated Impact:** `api_parse_resume` is an `async def` handler that offloads `parse_resume_with_llm` to `run_in_threadpool` (line 37), but calls `extract_text_from_upload()` synchronously on the event loop (line 31), which runs `pypdf.PdfReader` CPU-bound extraction and blocks concurrent requests while parsing large PDFs.
- **Fix Direction:** Wrap `extract_text_from_upload` in `await run_in_threadpool(...)` as well.

---

## 3. LLM Token & Cost Caps

### 3.1 Missing `max_tokens` cap on 3 of 4 LLM call sites — **FIXED**
- **Severity:** `HIGH`
- **Status:** `FIXED` (`tailor/service.py` sets `max_tokens=3000`, `tailor/parser.py` sets `3500`, `outreach/service.py` sets `400`.)
- **Category:** LLM Token & Cost Caps
- **Exact Location:**
  - `app/tailor/service.py:204-216` (`generate_tailored_diff` — no `max_tokens`)
  - `app/tailor/parser.py:126-133` (`parse_resume_with_llm` — no `max_tokens`)
  - `app/outreach/service.py:105-116` (`generate_outreach_dm` — no `max_tokens`)
  - *(Comparison: `app/matchers/llm_matcher.py:103` sets `"max_tokens": 800`)*
- **Measured/Estimated Impact:** Without `max_tokens`, a looping, verbose, or reasoning-enabled model can generate up to the provider/model context limit per request, causing unpredictable latency, timeouts, and runaway completion token spend (especially on `generate_outreach_dm`, which only needs ~150–250 tokens for a 3–5 sentence DM).
- **Fix Direction:** Set explicit `max_tokens` on every `post_chat_completion` payload (e.g., `350` for `outreach`, `2500–3500` for `tailor` and `parser`) or enforce a default ceiling in `app/llm/client.py`.

### 3.2 No per-run or daily LLM call/token budget in `filtrar_vagas_com_llm_em_lote` and `rejudge_pending_jobs` — **BY DESIGN**
- **Severity:** `HIGH`
- **Status:** `BY DESIGN` *(Single-owner local system; per-run/daily LLM call or token budgets are intentionally not enforced for now.)*
- **Category:** LLM Token & Cost Caps
- **Exact Location:**
  - `app/matchers/llm_matcher.py:162-253` (`filtrar_vagas_com_llm_em_lote`)
  - `app/pipeline.py:105-119, 138-169` (`_avaliar_e_persistir`, `rejudge_pending_jobs`)
  - `app/llm/client.py:133-143` (`post_chat_completion`)
- **Measured/Estimated Impact:** Every job passing Layer 1 is submitted to `ThreadPoolExecutor(max_workers=workers)` without a call/token cap. Although `post_chat_completion` logs `prompt_tokens`, `completion_tokens`, and `total_tokens`, nothing aggregates or enforces a budget.
- **Fix Direction:** No action needed now; revisit only if multi-user or metered-API caps are required later.

### 3.3 Unbounded `MasterProfile` schema, PDF upload pages, and catalog serialization in `generate_tailored_diff` — **FIXED**
- **Severity:** `MEDIUM`
- **Status:** `FIXED` (`app/models/profile.py` adds `Field(max_length=...)` bounds, `app/tailor/parser.py` blocks PDFs > 2 pages, and `app/tailor/service.py` caps serialized profile catalog at 10,000 chars.)
- **Category:** LLM Token & Cost Caps
- **Exact Location:**
  - `app/tailor/service.py:141-201` (`generate_tailored_diff`)
  - `app/models/profile.py:15-80` (`ProfileIdentity`, `ExperienceBullet`, `ExperienceEntry`, `EducationEntry`, `SkillGroup`, `MasterProfile` — no `max_length` constraints on strings or lists)
  - `app/tailor/parser.py:40-43` (`extract_text_from_upload` — reads all `reader.pages` without a page limit)
- **Measured/Estimated Impact:** While `description_md` is capped at `[:4500]` (`service.py:194`), `MasterProfile` fields and lists have no Pydantic `Field(max_length=...)` bounds, `extract_text_from_upload` accepts arbitrarily long PDFs, and `generate_tailored_diff` serializes the entire profile catalog into `user_prompt`.
- **Fix Direction:** Enforce a **two-layer cap**:
  1. **Domain / Input Validation Layer:** Add `Field(max_length=...)` bounds on `MasterProfile` string and list fields in `app/models/profile.py` (making oversized states impossible in JSON/DB and returning validation errors to the UI on save), and reject uploaded resume PDFs exceeding **2 pages** in `app/tailor/parser.py` (`len(reader.pages) > 2`).
  2. **Prompt Serialization Layer:** Cap total serialized profile catalog size in `app/tailor/service.py` before building `user_prompt`.

### 3.4 No idempotency / content-hash caching on on-demand LLM endpoints
- **Severity:** `LOW`
- **Category:** LLM Token & Cost Caps
- **Exact Location:**
  - `app/api/routers/tailor.py:69-141` (`POST /{job_id}/tailor`)
  - `app/api/routers/outreach.py:52-74` (`POST /{job_id}/outreach-dm`)
- **Measured/Estimated Impact:** Repeated clicks or retries on `POST /{job_id}/tailor` or `POST /{job_id}/outreach-dm` invoke the LLM again even when `job_row.description_md`, `profile.version`, and `include_cover_letter` have not changed.
- **Fix Direction:** Optionally hash `(job_id, description_hash, profile.version, include_cover_letter)` and return the cached `TailoredResumeRow` / `outreach_dm_md` unless `force=true` is passed.

---

## 4. Frontend Bottlenecks

### 4.1 Unconditional 5-second background polling of `/api/runs` from root `App.tsx` — **FIXED**
- **Severity:** `MEDIUM`
- **Status:** `FIXED` (`web/src/api/queries.ts` polls every 5s only when `is_running` is true, and every 60s when idle.)
- **Category:** Frontend Bottlenecks
- **Exact Location:**
  - `web/src/api/queries.ts:99-105` (`runQueries.overview` with `refetchInterval: 5_000`)
  - `web/src/App.tsx:88`
  - `web/src/features/triage/hooks/useTriageInbox.ts:73`
- **Measured/Estimated Impact:** `App.tsx` mounts `useQuery(runQueries.overview())` at the root shell, causing a `GET /api/runs` request (plus SQLite queries for 25 runs + pending count + provider registry lookup) every 5 seconds continuously—even when the user is idle on Profile/Settings/Tracker and no scrape run is active.
- **Fix Direction:** Use a dynamic `refetchInterval: (query) => query.state.data?.is_running ? 5_000 : 60_000` (or `false` when idle, relying on SSE + mutation invalidations).

### 4.2 Un-debounced search/filter inputs in Tracker, Rejection Dialog, and `DataTable` — **FIXED**
- **Severity:** `MEDIUM`
- **Status:** `FIXED` (`ApplicationTrackerPage.tsx`, `RunAuditLogDialog.tsx`, and `DataTable.tsx` now debounce filter inputs by 250ms.)
- **Category:** Frontend Bottlenecks
- **Exact Location:**
  - `web/src/features/tracker/ApplicationTrackerPage.tsx:25, 30-33, 61-65`
  - `web/src/features/scraper/components/RunAuditLogDialog.tsx:31-38, 85-92`
  - `web/src/components/DataTable.tsx:74-78`
  - *(Comparison: `web/src/features/triage/hooks/useTriageInbox.ts:60` properly uses `useDebounce(searchInput.value, 250)`.)*
- **Measured/Estimated Impact:**
  - Typing in `RunAuditLogDialog`'s layer filter (`layerFilter.value`) mutates the TanStack Query key on every keystroke, firing a new `GET /api/jobs` HTTP request per character.
  - `ApplicationTrackerPage` and `DataTable` re-filter up to 250–300 rows synchronously on every keystroke.
- **Fix Direction:** Apply `useDebounce(..., 250)` to `layerFilter` in `RunAuditLogDialog`, `searchFilter` in `ApplicationTrackerPage`, and the search input in `DataTable`.

### 4.3 Synchronous Markdown parsing, column recreation, and repeated array filtering in render
- **Severity:** `LOW`
- **Category:** Frontend Bottlenecks
- **Exact Location:**
  - `web/src/components/FormattedDescription.tsx:77-83` (`parseDescriptionBlocks(trimmed)`)
  - `web/src/features/tracker/components/TrackerTable.tsx:34` (`const columns: ColumnDef<JobSummary>[] = [...]`)
  - `web/src/features/tracker/components/KanbanBoard.tsx:138-147` (`jobs.filter(job => job.application?.status === col.id)` inside `columns.map`)
- **Measured/Estimated Impact:** `FormattedDescription` re-parses multi-kilobyte job descriptions on every parent render; `TrackerTable` recreates the `columns` array on every render (causing TanStack Table to recompute column state); `KanbanBoard` iterates `jobs` 6–7 times per render instead of grouping once.
- **Fix Direction:** Wrap `parseDescriptionBlocks`, `TrackerTable` `columns`, and `KanbanBoard` status grouping in `useMemo`.

### 4.4 Eager static imports of all feature pages and `ReviewStudioModal` in `App.tsx`
- **Severity:** `LOW`
- **Category:** Frontend Bottlenecks
- **Exact Location:**
  - `web/src/App.tsx:6-11`
- **Measured/Estimated Impact:** All 5 tab pages (`ProfileStudioPage`, `ScraperControlPage`, `SettingsPage`, `ApplicationTrackerPage`, `TriageInboxPage`) and `ReviewStudioModal`—along with `@dnd-kit/core`, `@dnd-kit/sortable`, and `@tanstack/react-table`—are statically imported in `App.tsx` and bundled into the initial JS chunk.
- **Fix Direction:** Lazy-load non-default tabs and `ReviewStudioModal` with `React.lazy` + `<Suspense>`.

---

## Prioritized Findings Summary

| ID | Severity | Category | Location | Issue |
| :--- | :--- | :--- | :--- | :--- |
| **2.1** | **HIGH** | Heavy / N+1 Queries | `app/db/ingest_repo.py:55-147` | Per-item N+1 lookups, lazy loads, and `flush()` in `upsert_scraped_jobs` |
| **2.2** | **HIGH** | Heavy / N+1 Queries | `app/db/orm.py:27,37,59,64`, `jobs_repo.py:63-97` | Index-bypassing `func.lower()`, missing sort/filter indexes, dual `ILIKE` scan |
| **3.1** | **HIGH** | LLM Token & Cost Caps | `app/tailor/service.py:204`, `parser.py:126`, `outreach/service.py:105` | Missing `max_tokens` on 3 of 4 LLM call sites |
| **3.2** | **HIGH** *(BY DESIGN)* | LLM Token & Cost Caps | `app/matchers/llm_matcher.py:162-253`, `app/pipeline.py:105-169` | No per-run or daily LLM call/token budget *(deferred: single-owner system)* |
| **1.1** | **MEDIUM** | Unbounded Lists | `app/api/routers/runs.py:104-118`, `LiveLogConsole.tsx:89` | Unbounded `logs_text` split and returned in full |
| **1.2** | **MEDIUM** | Unbounded Lists | `useTriageInbox.ts:28`, `ApplicationTrackerPage.tsx:29`, `RunAuditLogDialog.tsx:37` | Hardcoded 150–300 limits without offset pagination or virtualization |
| **2.3** | **MEDIUM** | Heavy / N+1 Queries | `app/db/jobs_repo.py:154-167`, `app/db/runs_repo.py:46-65` | N+1 lazy load in `ignore_jobs_by_company`; per-row delete in `delete_scrape_run` |
| **3.3** | **MEDIUM** | LLM Token & Cost Caps | `app/tailor/service.py:141-201`, `app/models/profile.py:15-80`, `app/tailor/parser.py:40-43` | Unbounded `MasterProfile` schema, >2-page PDF uploads, and prompt serialization |
| **4.1** | **MEDIUM** | Frontend Bottlenecks | `web/src/api/queries.ts:99-105`, `web/src/App.tsx:88` | Unconditional 5s polling of `/api/runs` regardless of active run/tab |
| **4.2** | **MEDIUM** | Frontend Bottlenecks | `RunAuditLogDialog.tsx:85`, `ApplicationTrackerPage.tsx:61`, `DataTable.tsx:74` | Un-debounced search/filter inputs (API calls per keystroke in `RunAuditLogDialog`) |
| **1.3** | **LOW** | Unbounded Lists | `app/db/jobs_repo.py:108`, `app/db/ingest_repo.py:257-285` | Unbounded `siblings`, `get_pending_llm_jobs`, and `get_jobs_for_pdf` |
| **2.4** | **LOW** | Blocking Async I/O | `app/api/routers/profile.py:24-31` | Synchronous `pypdf` PDF parsing inside `async def api_parse_resume` |
| **3.4** | **LOW** | LLM Token & Cost Caps | `app/api/routers/tailor.py:69`, `outreach.py:52` | No content-hash caching on on-demand tailor/outreach endpoints |
| **4.3** | **LOW** | Frontend Bottlenecks | `FormattedDescription.tsx:83`, `TrackerTable.tsx:34`, `KanbanBoard.tsx:138` | Un-memoized Markdown parsing, column definitions, and Kanban grouping |
| **4.4** | **LOW** | Frontend Bottlenecks | `web/src/App.tsx:6-11` | Eager static imports of all tabs and `ReviewStudioModal` |
