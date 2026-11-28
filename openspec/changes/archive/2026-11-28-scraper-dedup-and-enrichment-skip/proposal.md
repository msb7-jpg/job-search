# Proposal: Scraper Multi-Key Deduplication & Pre-Enrichment Skip

## Why

Repeated scraper runs were re-fetching, re-enriching, and reporting previously stored jobs as `total_new` in `scrape_runs`, creating the impression of hundreds of new jobs when most were already persisted in SQLite. Investigation against `app/data/job_search.db` identified four combined causes:

1. `upsert_scraped_jobs()` returned newly inserted rows and pre-existing unevaluated/`PENDING` rows in a single list, so `ScrapeRunRow.total_new` counted pre-existing jobs as new.
2. Deduplication relied solely on `url_hash`, duplicating rows when a provider changed URL formatting (`FullStack` `?jobId=` vs `/jobs/`) or regional subdomains (`br.linkedin.com` vs `www.linkedin.com`).
3. `JobProviderStrategy.fetch_jobs()` executed HTTP `enrich_job()` calls on 100% of candidates before checking SQLite.
4. Intra-provider reposts (same `provider`, different `job_id`, identical `canonical_key`) created redundant rows and duplicate LLM evaluations, while some legacy `APPROVED` rows lacked `ApplicationRow` records.

## What Changes

- **Multi-key deterministic deduplication (`app/db.py`):**
  - Normalize regional `*.linkedin.com` subdomains to `www.linkedin.com` in `compute_url_hash()`.
  - Add `deduplicate_job_items()`, `KnownEvaluatedJobs`, `load_evaluated_job_keys()`, and `UpsertResult` separating `newly_inserted`, `requeued_existing`, and `already_evaluated`.
  - Match existing jobs in `upsert_scraped_jobs()` across `url_hash`, `(provider, external_id)`, and intra-provider `(provider, canonical_key)` while preserving cross-provider siblings.
  - Ensure `ApplicationRow(status="NEW")` exists for re-seen jobs and run idempotent legacy sanitization in `init_db()`.
- **Pre-enrichment skip (`app/providers/base.py`):**
  - Pass `known_evaluated` via `ProviderContext` and skip HTTP `enrich_job()` for already-evaluated jobs while retaining them in the batch to refresh `last_seen_at`.
- **Pipeline metrics (`app/pipeline.py`):**
  - Set `ScrapeRunRow.total_new` strictly from `len(upsert_result.newly_inserted)`.

## Capabilities

### New Capabilities
- `job-deduplication`: Multi-key scraper deduplication, pre-enrichment SQLite skip, exact `total_new` accounting, and idempotent legacy record sanitization.

### Modified Capabilities
- None.

## Impact

- Modified files: `app/db.py`, `app/providers/base.py`, `app/pipeline.py`, `docs/BUSINESS_RULES.md`, `docs/FLOWS.md`, `tests/test_db_and_dedup.py`, and test callers of `upsert_scraped_jobs()`.
