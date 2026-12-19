# Provider Cleanup, Parser Fixes & GitHub Vagas Expansion

## Context
Analysis of `app/data/job_search.db` (17 scrape runs, 4,200 jobs, 100 approved) and live endpoint probes surfaced three distinct categories of issues:
- **Broken or low-yield providers (8):** `Rippling` (HTTP 403), `Recruitee` (single Dutch bank `bunq`), `CI&T` (redundant Lever wrapper), and global boards with near-zero junior Brazil/LATAM yield (`RemoteOK`, `WWR`, `Himalayas`, `Arbeitnow`, `HN Hiring`).
- **Real parser bugs (3):**
  1. `Get on Board`: numeric seniority `id=2` (Junior/Trainee) was mapped to `PLENO` and dropped under `JUNIOR` filtering; Spanish LATAM dev titles were missing from title matching.
  2. `Greenhouse`: `"Home based"` locations (e.g. Canonical's 156 remote roles) were not recognized as `REMOTO`.
  3. `LinkedIn`: structured `description__job-criteria-list` seniority metadata on job posting detail HTML was ignored.
- **Configuration & coverage gaps:**
  - `ats_tenants.json` contained a 404 slug (`cursor`) and mostly US-onsite SF startups.
  - `search_config.json` had a typo (`"Foward"`) and missing closing parenthesis in the FDE query, plus 4 zero-result Gupy queries (`Django`, `FastAPI`, `Flask`, `React.js`).
  - High-signal Brazilian GitHub Issues job boards (`backend-br/vagas`, `frontendbr/vagas`, `react-brasil/vagas`) were missing.

## Changes
1. **Remove 8 providers:** Delete `app/providers/{rippling,recruitee,ciandt,remoteok,weworkremotely,himalayas,arbeitnow,hn_hiring}/` and update `app/providers/__init__.py` and `SearchQueriesSection.tsx`.
2. **Fix parsers:**
   - `app/providers/getonboard/provider.py`: fix numeric seniority ID mapping (`1`/`2` -> `JUNIOR`, `3` -> `PLENO`, `4`/`5` -> `SENIOR`) and include Spanish LATAM developer title terms.
   - `app/providers/greenhouse/provider.py`: recognize `"home based"`, `"home-based"`, `"work from home"`, and `"anywhere"` as `WorkModelEnum.REMOTO`.
   - `app/providers/linkedin/fetcher.py`: extract `description__job-criteria-list` seniority metadata during enrichment and reconcile it with text-based seniority classification.
3. **Refresh `app/providers/ats_common/data/ats_tenants.json`:** Keep active ATS engines with live-verified BR/LATAM-friendly and remote-first slugs (`gympass`, `quintoandar`, `brex`, `wildlifestudios`, `gitlab`, `canonical`, `loadsmart`, `kavak`, `supabase`, `langchain`, `linear`, `zapier`, `vanta`, `huggingface`).
4. **Fix `app/data/search_config.json`:** Fix the FDE query typo/parenthesis and remove the 4 zero-result Gupy `queries_ats`.
5. **Add `GitHubVagasProvider` (`app/providers/github_vagas/`):** Fetch open issues from `backend-br/vagas`, `frontendbr/vagas`, and `react-brasil/vagas` via the GitHub REST API (optional `GITHUB_TOKEN`), skip pull requests, filter by title terms, remote model, and seniority labels, extract company names from issue titles, and record per-repo `query_stats`.
6. **Update tests and docs:** Update `tests/test_international_ats_providers.py`, `tests/test_international_open_boards.py`, `tests/test_provider_strategy.py`, `tests/test_query_stats.py`, `docs/ARCHITECTURE.md`, and `docs/QUERY_GUIDE.md`.

## Verification
- `make check` exits `0` with no new warnings or suppressed checks.
