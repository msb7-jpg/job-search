# Design: Scraper Multi-Key Deduplication & Pre-Enrichment Skip

## Context

`app/db.py` previously deduplicated only by `url_hash` and returned a 2-tuple `(to_evaluate, already_evaluated)` from `upsert_scraped_jobs()`. `app/providers/base.py` ran concurrent HTTP enrichment before SQLite lookup, and `app/pipeline.py` wrote `len(to_evaluate)` into `ScrapeRunRow.total_new`.

## Decisions

1. **Shared In-Memory Batch Deduplication (`deduplicate_job_items`):** Extracted into `app/db.py` and shared by `JobProviderStrategy._deduplicate_batch()` and `_coletar_vagas_concorrente()` to avoid duplicated logic and stay within `check_python_hygiene.py` line limits.
2. **Pre-Enrichment Lookup via `KnownEvaluatedJobs`:** Lightweight frozen dataclass of `frozenset`s (`url_hashes`, `provider_external_ids`, `provider_canonical_keys`) loaded once per `run_pipeline()` and passed via `ProviderContext.known_evaluated`.
3. **Structured `UpsertResult`:** Replaces the 2-tuple return of `upsert_scraped_jobs()` with `newly_inserted`, `requeued_existing`, and `already_evaluated`, plus `.to_evaluate`.
4. **Idempotent Legacy Sanitization (`_sanitize_legacy_job_records`):** Executed inside `init_db()` to backfill missing `ApplicationRow(status="NEW")` on `APPROVED` jobs and remove redundant exact `(provider, external_id)` duplicates that have neither `tailored_resumes` nor non-`NEW` applications.

## Risks / Trade-offs

- **Breaking signature change on `upsert_scraped_jobs()`:** Follows the repository's full-ownership rule (no legacy tuple shim); all internal and test callers were updated directly.
