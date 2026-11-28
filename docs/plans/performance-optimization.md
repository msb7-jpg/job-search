# Spec: Performance & Cost Optimization Remediation

**Source Audit:** [`docs/audits/performance-audit.md`](../audits/performance-audit.md)  
**Scope:** Resolve all `HIGH` and `MEDIUM` findings (excluding `3.2`, which is `BY DESIGN`) plus `2.4` (`run_in_threadpool` for PDF parsing).

---

## 1. Database Queries, Indexes & Bulk Operations (`2.1`, `2.2`, `2.3`, `2.4`)

1. **Batch Lookup & Eager Loading in `upsert_scraped_jobs` (`app/db/ingest_repo.py`):**
   - Pre-fetch existing `JobRow` candidates in chunks using `IN` queries on `url_hash`, `(provider, external_id)`, and `(provider, canonical_key)` with `options(joinedload(JobRow.evaluation), joinedload(JobRow.application))`.
   - Resolve matches in-memory via lookup dicts instead of per-item `_find_existing_job` queries and lazy loads.
   - Use `session.add_all(...)` instead of per-item `session.flush()`.
2. **Index Alignment & Missing Indexes (`app/db/orm.py`, `app/db/engine.py`, `app/db/ingest_repo.py`):**
   - Remove `func.lower(JobRow.provider)` in `_find_existing_job` / batch lookups so SQLite uses `ix_jobs_provider_external_id` and `ix_jobs_provider_canonical_key` (normalize `provider` on write/lookup).
   - Add `index=True` on `JobRow.last_seen_at`, `JobEvaluationRow.layer1_score`, and `JobEvaluationRow.llm_score` in `app/db/orm.py`, plus `CREATE INDEX IF NOT EXISTS` in `init_db()`.
3. **Bulk Mutations (`app/db/jobs_repo.py`, `app/db/runs_repo.py`):**
   - `ignore_jobs_by_company`: replace lazy-loaded `row.application` loop with a single bulk `UPDATE applications SET status = 'IGNORED', updated_at = :now WHERE ...`.
   - `delete_scrape_run`: replace per-row `session.delete(job)` loop with bulk `UPDATE jobs SET scrape_run_id = NULL` (preserved) and bulk `DELETE FROM jobs` (deleted).
4. **Non-blocking PDF Extraction (`app/api/routers/profile.py`):**
   - Offload `extract_text_from_upload()` to `await run_in_threadpool(...)` inside `async def api_parse_resume`.

---

## 2. LLM `max_tokens` & Two-Layer Profile / PDF Caps (`3.1`, `3.3`)

1. **Explicit `max_tokens` (`3.1`):**
   - `app/tailor/service.py`: set `"max_tokens": 3000`.
   - `app/tailor/parser.py`: set `"max_tokens": 3500`.
   - `app/outreach/service.py`: set `"max_tokens": 400`.
2. **Two-Layer `MasterProfile` & 2-Page PDF Cap (`3.3`):**
   - **Layer 1 (Domain & Upload Validation):**
     - `app/models/profile.py`: add `Field(max_length=...)` bounds on `ProfileIdentity`, `ExperienceBullet`, `ExperienceEntry`, `EducationEntry`, `SkillGroup`, `LanguageEntry`, and `MasterProfile` (strings and lists). Invalid saves via `PUT /api/profile` return HTTP `422`.
     - `app/tailor/parser.py` & `app/api/routers/profile.py`: reject uploaded PDFs with `len(reader.pages) > 2` via `ResumeParseError.too_many_pages(page_count)` (mapped to HTTP `400`).
   - **Layer 2 (Prompt Serialization Cap):**
     - `app/tailor/service.py`: cap total serialized profile catalog size (`_MAX_PROFILE_CATALOG_CHARS = 10_000`) when constructing `user_prompt`.

---

## 3. API & Frontend Pagination, Polling, and Debouncing (`1.1`, `1.2`, `4.1`, `4.2`)

1. **Run Logs `tail` Parameter (`1.1`):**
   - `app/api/routers/runs.py`: add `tail: int = Query(default=500, ge=1, le=5000)` to `GET /api/runs/{run_id}/logs` and slice the last `tail` non-empty lines. Regenerate `web/src/api/openapi.d.ts` via `make gen-api-types`.
2. **Triage Inbox Load-More Pagination (`1.2`):**
   - `web/src/features/triage/hooks/useTriageInbox.ts` & `InboxList.tsx`: track `pageLimit` (starting at `100`, incrementing by `100` up to `500` via a "Load more" button when `totalCount > jobs.length`).
3. **Adaptive `/api/runs` Polling (`4.1`):**
   - `web/src/api/queries.ts`: change `runQueries.overview()` `refetchInterval` to `(query) => (query.state.data?.is_running ? 5_000 : 60_000)`.
4. **Debounced Filter Inputs (`4.2`):**
   - Add `useDebounce(..., 250)` to `layerFilter` in `RunAuditLogDialog.tsx`, `searchFilter` in `ApplicationTrackerPage.tsx`, and the search input in `DataTable.tsx`.

---

## 4. Verification & Documentation

- Add unit/API tests in `tests/test_performance_caps.py` covering:
  - `upsert_scraped_jobs` batching / query count & new DB indexes
  - `GET /api/runs/{run_id}/logs?tail=...`
  - `max_tokens` presence in `tailor`, `parser`, and `outreach` payloads
  - `MasterProfile` `max_length` validation & 2-page PDF upload rejection (`HTTP 400`)
- Update `docs/FLOWS.md` (Section 7: `MasterProfile` bounds & 2-page PDF limit) and `docs/audits/performance-audit.md` (mark resolved items `FIXED`).
- Run `make gen-api-types` and `make check` (`exit 0`).
