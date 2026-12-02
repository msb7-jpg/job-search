# ADR 0007: Broad LinkedIn Recall with Upper-Layer Seniority & Stack Filtering

- **Status:** Accepted
- **Date:** 2026-11-29

## Context
After consolidating providers in `LinkedInProvider`, LinkedIn Guest Search was restricted to a single `location="Brazil"`, a 24-hour window (`f_TPR=r86400`), and LinkedIn's `f_E=2` (Entry-Level/Junior) URL parameter. In practice, this severely starved raw job recall:
- Many Brazilian junior/early-career postings do not set LinkedIn's `f_E=2` metadata tag and were excluded before description inspection.
- Dropping `"Remote"` (international/LATAM) searches eliminated ~87% of previously observed raw LinkedIn volume.
- A strict 24-hour window missed valid postings between runs even though SQLite already deduplicates and skips previously evaluated jobs.

## Decision
1. **Multi-Location LinkedIn Search (`app/core/config.py`, `app/providers/linkedin/provider.py`):**
   - `Settings.localizacoes_linkedin` defaults to `["Brazil", "Remote"]`, and `LinkedInProvider.search_jobs()` executes each configured query across all listed locations.
2. **Defer Seniority Filtering to Upper Layers (`app/providers/linkedin/fetcher.py`):**
   - Remove `&f_E=2` from the LinkedIn Guest Search API URL. Seniority (`JUNIOR`) continues to be enforced by `enriquecer_vaga_linkedin()`, Layer 1 (`aplicar_camada_1()`), and the Layer 2 LLM judge.
3. **7-Day LinkedIn Time Window (`app/core/config.py`):**
   - Set `Settings.filtro_tempo` default to `TimeFilterEnum.ULTIMA_SEMANA` (`f_TPR=r604800`), relying on SQLite `KnownEvaluatedJobs` pre-enrichment skipping and `url_hash` deduplication to avoid re-evaluating old postings.
4. **Preserve Strict Stack Matching:**
   - Keep `primary_skill = "Python"` and `threshold_minimo_match = 60` unchanged so broadened recall does not admit unrelated frontend-only roles.

## Consequences
- Raw LinkedIn recall and qualified match volume increase substantially without relaxing Python/remote/junior quality gates.
- Each run executes `len(queries_jobs) * len(localizacoes_linkedin)` search requests, with repeat-run enrichment cost bounded by `KnownEvaluatedJobs` skipping.
