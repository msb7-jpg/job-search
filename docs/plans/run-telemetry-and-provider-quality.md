# Run Telemetry & International Provider Quality Improvements

> **Status:** Implemented  
> **Scope:** `app/providers/`, `app/shared/`, `app/db/`, `app/pipeline.py`, `app/api/`, `web/src/features/scraper/`, `docs/`, `tests/`

---

## 1. Problem Statement

Empirical inspection of Run #3 (`18` providers, `591` fetched, `241` new, `0` approved) vs. Run #2 (`5` providers, `919` fetched, `21` approved) uncovered two classes of issues:

1. **Provider & Filter Noise / Low Yield:**
   - **Ashby `isRemote` vs. `workplaceType` precedence bug:** `OpenAI` sets `isRemote: True` alongside `workplaceType: "Hybrid"` and `location: "San Francisco"`. Checking `isRemote` first misclassified 68+ San Francisco roles as `WorkModelEnum.REMOTO`, flooding the DB (`140/241` new rows) and wasting LLM calls.
   - **Title-term substring bug:** `extract_title_terms()` strips `"dev "` (intended to avoid `"development"`) into `"dev"`, causing `matches_title_terms()` to pull *Business/Sales/Corporate Development* roles from Greenhouse and Ashby, which Layer 0 immediately discards.
   - **Layer 1 regional gaps:** `BLOQUEADOS_LOCALIZACAO_INCOMPATIVEL` and `BLOQUEADOS_RESTRICAO_DESCRICAO` lacked explicit non-remote city hubs (`San Francisco`, `Foster City`, `Dallas-Fort Worth`, `Cairo` / `Egypt`, etc.) and regional restriction strings (`must reside in india`, etc.), letting non-LATAM local roles reach the LLM Judge.
   - **Broken / stale endpoints & tenant registry:**
     - `CI&T` WordPress portal URL returns `404`; CI&T actually publishes active openings via Lever JSON (`https://api.lever.co/v0/postings/ciandt?mode=json`).
     - `ats_tenants.json` contained `404` Lever slugs (`anthropic`, `mistral`, `langchain`), `404` Greenhouse slugs (`posthog`, `automattic`), misplaced slugs (`supabase` and `posthog` are on Ashby; `vercel` is on Greenhouse; `anthropic` is on Greenhouse), and empty `recruitee`/`rippling` lists.
     - `Himalayas` hit `/jobs/api` (unfiltered 60 latest across all industries) instead of `/jobs/api/search?q=<skill>`; `Jobicy` queried 50 general jobs without `tag`; `Get on Board` omitted `expand=["company"]`, leaving `company = "N/A"`.
     - `LinkedIn` pagination silently `break`ed on non-200/proxy errors without logging or marking truncated queries.

2. **Per-Run Query & Parameter Visibility:**
   - `scrape_query_stats` only tracked `jobs` (aggregating `"Brazil"` + `"Remote"` into one row and omitting failed queries), `ats` (Gupy), and `inhire` (merging InHire + CI&T), with no `provider`, `location`, or `status` columns.
   - `ScrapeRunRow` did not snapshot the active search parameters (`senioridade_filtro`, `apenas_remoto`, `threshold_minimo_match`, `filtro_tempo`, `localizacoes_linkedin`, `queries_*`, `use_proxy`, `use_llm`) used during that run.
   - The Scraper UI had no per-run view showing executed queries/boards, active parameters, and per-provider outcomes (`New`, `Approved`, `LLM Rejected`, `Layer 0/1 Skipped`).

---

## 2. Design

### Block 1 — Provider Yield, Precision & Layer 1 Filtering
1. **`app/providers/ats_common/helpers.py`:** Update `matches_title_terms()` to enforce word boundaries (`(?<!\w)...(?!\w)`) when matching title terms so `"dev"` never matches `"development"` or `"device"`, while keeping `"python"`, `"full-stack"`, `"node.js"`, etc. intact.
2. **`app/providers/ashby/provider.py`:** Evaluate `workplaceType` (`hybrid`, `onsite`/`on-site`) **before** `isRemote is True` in `_map_ashby_work_model()`.
3. **`app/shared/blocklists.py`:** Add explicit regional restrictions (`must reside in india`, `india residents only`, `cairo, egypt`, `dallas-fort worth`, `foster city, ca`, `san francisco`, `seattle`) without blocking generic `"united states"` / `"estados unidos"` remote-LATAM posts.
4. **`app/providers/linkedin/fetcher.py` & `provider.py`:** Log a warning when pagination terminates early on `response is None` or `status_code != 200`, and return truncation status so `query_stats` records `(location, status="TRUNCATED"|"OK")`.
5. **`app/providers/ciandt/provider.py`:** Switch `CiandtProvider` to fetch CI&T's active public Lever postings (`https://api.lever.co/v0/postings/ciandt?mode=json`) using shared Lever parsing (`parse_lever_job`) normalized to `provider="CI&T"`.
6. **`app/providers/himalayas/provider.py`, `jobicy/provider.py`, `getonboard/provider.py`:**
   - `Himalayas`: query `https://himalayas.app/jobs/api/search` for top configured ATS/skill terms (`primary_skill` + `queries_ats[:3]`, deduplicated, falling back to `/jobs/api` when empty) and record stats.
   - `Jobicy`: query `tag=<primary_skill>` (e.g. `python`) + general `count=50` feed (deduplicated) and record stats.
   - `Get on Board`: pass `expand=["company"]` so `company.data.attributes.name` is populated, and record stats.
7. **`app/providers/ats_common/data/ats_tenants.json`:** Replace 404/misplaced slugs with verified active slugs across `greenhouse`, `lever`, `ashby`, `workable`, `recruitee`, and `rippling`.

### Block 2 — Per-Run Parameter Snapshot & Query Telemetry
1. **ORM & Additive Migrations (`app/db/orm.py`, `app/db/engine.py`):**
   - `ScrapeRunRow.config_snapshot_json` (`TEXT NOT NULL DEFAULT '{}'`): stores `providers_selected`, `use_proxy`, `use_llm`, `senioridade_filtro`, `apenas_remoto`, `threshold_minimo_match`, `max_anos_experiencia`, `filtro_tempo`, `localizacoes_linkedin`, `queries_jobs`, `queries_ats`, and `termos_cargo_inhire`.
   - `ScrapeQueryStatRow`: add `provider` (`VARCHAR(64) DEFAULT ''`), `location` (`VARCHAR(128) DEFAULT ''`), and `status` (`VARCHAR(32) DEFAULT 'OK'`).
2. **Collector & Pipeline (`app/providers/base.py`, `app/pipeline.py`, `app/db/runs_repo.py`):**
   - Extend `QueryStatsCollector` to track `(target, query_text, provider, location, status)` while keeping Settings `GET /api/config/query-stats` scoped to `("jobs", "ats", "inhire")` aggregates.
   - Record per-provider/board/query telemetry across all active providers (LinkedIn per `(keyword, location)`, Gupy per query, InHire/CI&T/FullStack title terms with distinct `provider`, open boards & JSON ATSs per feed/query/tenant).
   - Add `get_scrape_run_details(session, run_id)` returning the run row, parsed `config_snapshot`, run-scoped `query_stats`, and per-provider job outcome counts from `jobs` + `job_evaluations`.
3. **API & Frontend (`app/api/schemas.py`, `app/api/routers/runs.py`, `web/src/features/scraper/`):**
   - Add `GET /api/runs/{run_id}/details` (`ScrapeRunDetailResponse`) and regenerate `web/src/api/openapi.d.ts` via `make gen-api-types`.
   - Add **View Run Details & Queries** action in `ScrapeRunsTable.tsx` opening `RunDetailsDialog.tsx` with parameter snapshot, per-provider breakdown, and searchable per-run query/board stats.
   - Update `docs/ARCHITECTURE.md`, `docs/BUSINESS_RULES.md`, `docs/FLOWS.md`, unit tests, and E2E tests (`web/e2e/scraper-rejudge-to-inbox.spec.ts` or new assertion in scraper E2E).
