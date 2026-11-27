# ADR 0002: Deterministic Two-Key Deduplication & Fail-Closed LLM Judge

- **Status:** Accepted
- **Date:** 2026-11-25

## Context
Earlier pipeline runs overwrote JSON files daily, used Python's randomized `hash(link)` for fallback IDs, and silently approved jobs with a fake `score_llm=70` when the local LLM server was offline.

## Decision
1. **Deterministic Two-Key Deduplication (`app/db.py`):**
   - `url_hash`: `UNIQUE` 16-char `sha256` of normalized URL (tracking params stripped).
   - `canonical_key`: indexed, non-unique 16-char `sha256` of `company|title|work_model` to group cross-provider duplicates without losing direct ATS links.
   - Existing `url_hash` rows update `last_seen_at` without re-running LLM evaluation.
2. **Fail-Closed LLM Evaluation:**
   - LLM timeouts, connection errors, or invalid JSON persist `llm_approved=False` and `llm_status="PENDING"`, recoverable via `make rejudge` or the UI Rejudge button.

## Consequences
- IDs are deterministic across Python processes and runs.
- Users never get false-positive approvals during LLM outages, and pending jobs are cleanly retried later.
