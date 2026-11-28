# job-deduplication Specification

## Purpose
Define deterministic multi-key deduplication, pre-enrichment SQLite skipping, exact `total_new` run accounting, and idempotent legacy database sanitization across repeated scraper runs.

## ADDED Requirements

### Requirement: Multi-Key Deterministic Deduplication
The persistence layer SHALL deduplicate scraped jobs across executions using a 3-level lookup: normalized `url_hash` (including normalizing `*.linkedin.com` hosts to `www.linkedin.com`), `(provider, external_id)`, and intra-provider `(provider, canonical_key)`. Cross-provider duplicates with distinct providers SHALL remain separate rows linked by `canonical_key` as siblings.

#### Scenario: Provider changes URL format for same external job ID
- **WHEN** a job with `(provider="FullStack", external_id="fullstack_u1")` was stored with `?jobId=u1` and a subsequent run yields `/jobs/u1`
- **THEN** `upsert_scraped_jobs()` matches the existing row by `(provider, external_id)`, updates `last_seen_at`, and creates no duplicate row

#### Scenario: Intra-provider repost vs cross-provider sibling
- **WHEN** the same provider returns another `external_id` with an identical `canonical_key`
- **THEN** it is matched as an existing job for that provider, whereas a job with the same `canonical_key` from a different provider is inserted as a separate sibling row

### Requirement: Pre-Enrichment Skip for Already-Evaluated Jobs
`run_pipeline()` SHALL load `KnownEvaluatedJobs` (`APPROVED`, `REJECTED`, `SKIPPED`) from SQLite into `ProviderContext` before running providers, and `JobProviderStrategy.fetch_jobs()` SHALL skip HTTP `enrich_job()` calls for matching jobs while keeping them in the batch to refresh `last_seen_at`.

#### Scenario: Second consecutive scrape run
- **WHEN** `run_pipeline()` executes twice consecutively with the same job already evaluated
- **THEN** `enrich_job()` is invoked 0 times on the second run and `last_seen_at` is refreshed

### Requirement: Exact New-Job Accounting and Legacy Sanitization
`upsert_scraped_jobs()` SHALL return `UpsertResult` separating `newly_inserted`, `requeued_existing`, and `already_evaluated`, and `ScrapeRunRow.total_new` SHALL count only `newly_inserted` rows. `init_db()` SHALL idempotently backfill missing `ApplicationRow(status="NEW")` on `APPROVED` jobs and consolidate exact `(provider, external_id)` duplicates without discarding active applications or tailored resumes.

#### Scenario: Pre-existing unevaluated job re-seen in a new run
- **WHEN** a pre-existing job without a `JobEvaluationRow` is returned by a scraper
- **THEN** it is placed in `requeued_existing`, receives an `ApplicationRow(status="NEW")` if missing, and does NOT increment `ScrapeRunRow.total_new`
