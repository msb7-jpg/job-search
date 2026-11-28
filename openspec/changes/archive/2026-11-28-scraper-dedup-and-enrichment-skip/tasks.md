# Tasks: Scraper Multi-Key Deduplication & Pre-Enrichment Skip

- [x] 1. Normalize `*.linkedin.com` subdomains in `compute_url_hash()` and add `KnownEvaluatedJobs`, `UpsertResult`, `deduplicate_job_items()`, and `load_evaluated_job_keys()` in `app/db.py`.
- [x] 2. Implement 3-level lookup (`url_hash`, `(provider, external_id)`, intra-provider `(provider, canonical_key)`), `ApplicationRow` integrity guard, and `_sanitize_legacy_job_records()` in `app/db.py`.
- [x] 3. Add `known_evaluated` to `ProviderContext` and skip `enrich_job()` for already-evaluated jobs in `app/providers/base.py`.
- [x] 4. Update `app/pipeline.py` to load `KnownEvaluatedJobs`, use `UpsertResult`, and record `total_new = len(upsert_result.newly_inserted)`.
- [x] 5. Update `docs/BUSINESS_RULES.md`, `docs/FLOWS.md`, and `tests/test_db_and_dedup.py` (plus test callers), and verify with `make check`.
