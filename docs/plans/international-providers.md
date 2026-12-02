# International Tech Job Providers & ATS-First Expansion

> **Status:** Phases 1 & 2 Implemented (Phase 3 Deferred / Pending)  
> **Scope:** `app/providers/`, `app/core/config.py`, `app/shared/`, `docs/`, `tests/`

---

## 1. Overview & Motivation

To escape noisy commercial job aggregators and ghost postings, `job-search` adopts an **ATS-first + open remote board** architecture:

- **Phase 1 (Zero-Config Open Remote Boards & Community Feeds):** `Himalayas`, `Get on Board`, `HN Hiring` (Algolia + monthly "Who is Hiring?" thread), `RemoteOK`, `Jobicy`, `Arbeitnow`, `WWR` (We Work Remotely), and `Remotive` (disabled by default due to strict 4 req/day rate limits).
- **Phase 2 (Core Public JSON ATS APIs):** `Greenhouse`, `Lever` (US + EU fallback), `Ashby`, `Workable`, `Recruitee`, and `Rippling`, driven by an external company slug registry (`app/providers/ats_common/data/ats_tenants.json`).
- **Phase 3 (Deferred / Future):** Extended ATSs (`Personio`, `SmartRecruiters`, `Workday`, `Teamtailor`, `Breezy HR`, `Gem`) and VC/OSS boards (`Consider`, `Getro`, `a16z Speedrun`, `Algora.io`).

### Explicitly Excluded Platforms (Non-Providers)
Per ToS, anti-bot protections, or absence of public APIs:
- **Hiring.cafe:** Protected by Cloudflare Turnstile with no public backend API (official MCP connector `https://hiringcafe.com/api/mcp` is for personal assistant sessions only).
- **Welcome to the Jungle (Otta):** No documented public API.
- **Wellfound / YC Work at a Startup:** Scraping prohibited by ToS.
- **Remote Rocketship:** No public API documentation.
- **Passive / Reverse Recruiting:** `Arc.dev`, `Mercor` (manual profiles only); `Polywork` (shut down Jan 2025), `Hired.com` (absorbed into LHH/Adecco 2024), `Turing` (pivoted to AI training data in 2026), `Toptal`/`Gun.io`/`Revelo`/`Underdog.io` (seniority/US eligibility barriers).

---

## 2. Implementation Checklist

### Shared Infrastructure, Config & Layer 1
- [x] Shared ATS helpers (`app/providers/ats_common/helpers.py`): `load_ats_tenants`, `extract_title_terms`, `matches_title_terms`, `build_deterministic_job_id` (`sha256`), `clean_html_description` (`unescape_twice`), `parse_ms_timestamp`, `parse_iso_or_utc_date`, `format_salary_range`, and `fetch_ats_tenants_concurrently`.
- [x] External tenant slug registry (`app/providers/ats_common/data/ats_tenants.json`) following the `inhire_tenants.json` style for `greenhouse`, `lever`, `ashby`, `workable`, `recruitee`, and `rippling`.
- [x] Settings updates (`app/core/config.py`): `provedores_desabilitados = ["Remotive"]`, `ats_tenants_file`, `max_paginas_boards = 3`, `remotive_cooldown_hours = 6`.
- [x] Layer 1 international remote eligibility (`app/shared/blocklists.py`, `app/shared/classifiers.py`): `BLOQUEADOS_RESTRICAO_DESCRICAO` rejects US/EU/UK-locked remote clauses (`"must reside in the us"`, `"w2 only"`, `"us citizens only"`, `"authorized to work in the us"`, `"eu residents only"`, `"uk residents only"`).

### Phase 1: Open Remote Boards & Community Feeds (8/8 Implemented)
- [x] **Himalayas (`Himalayas`):** `app/providers/himalayas/provider.py` — `GET https://himalayas.app/jobs/api` (paginated), seniority, salary range/currency, location/timezone restrictions, attribution link.
- [x] **Get on Board (`Get on Board`):** `app/providers/getonboard/provider.py` — `GET https://www.getonbrd.com/api/v0/categories/programming/jobs` (JSON:API), LATAM/remote modality filter, salary formatting.
- [x] **HN Hiring (`HN Hiring`):** `app/providers/hn_hiring/provider.py` — `GET https://hn.algolia.com/api/v1/search_by_date?tags=job` + latest monthly `"Ask HN: Who is hiring?"` thread comments via `items/{story_id}`.
- [x] **RemoteOK (`RemoteOK`):** `app/providers/remoteok/provider.py` — `GET https://remoteok.com/api`, discards element `[0]` legal notice, filters zero salaries, includes backlink attribution.
- [x] **Jobicy (`Jobicy`):** `app/providers/jobicy/provider.py` — `GET https://jobicy.com/api/v2/remote-jobs?count=50`, extracts `jobGeo`, seniority, and annual salary range.
- [x] **Arbeitnow (`Arbeitnow`):** `app/providers/arbeitnow/provider.py` — `GET https://www.arbeitnow.com/api/job-board-api`, `remote` filter + optional `enrich_job()` HTTP 302 `/apply` redirect resolution to real ATS URLs.
- [x] **We Work Remotely (`WWR`):** `app/providers/weworkremotely/provider.py` — `GET https://weworkremotely.com/categories/remote-programming-jobs.rss`, regex `<item>`/`<link>` + CDATA unescaping + `html_to_markdown()`.
- [x] **Remotive (`Remotive`):** `app/providers/remotive/provider.py` — `GET https://remotive.com/api/remote-jobs?category=software-dev`, disabled by default in `Settings`, 6-hour local cooldown guard (`remotive_last_fetch.txt`).

### Phase 2: Core Public JSON ATS Providers (6/6 Implemented)
- [x] **Greenhouse (`Greenhouse`):** `app/providers/greenhouse/provider.py` — `GET https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true`, unescapes doubly-encoded HTML (`unescape_twice=True`).
- [x] **Lever (`Lever`):** `app/providers/lever/provider.py` — `GET https://api.lever.co/v0/postings/{slug}?mode=json`, automatic 404 fallback to `api.eu.lever.co`, converts `createdAt` ms timestamp.
- [x] **Ashby (`Ashby`):** `app/providers/ashby/provider.py` — `GET https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true`, skips `isListed is False`, formats `compensation.summaryComponents`.
- [x] **Workable (`Workable`):** `app/providers/workable/provider.py` — `GET https://apply.workable.com/api/v1/widget/accounts/{slug}?details=true`, maps `telecommuting: true` to `WorkModelEnum.REMOTO`.
- [x] **Recruitee (`Recruitee`):** `app/providers/recruitee/provider.py` — `GET https://{slug}.recruitee.com/api/offers/`, maps `remote`/`hybrid`/`on_site` flags, `salary{min, max}`, and normalizes `"YYYY-MM-DD HH:MM:SS UTC"` dates.
- [x] **Rippling (`Rippling`):** `app/providers/rippling/provider.py` — `GET https://ats.rippling.com/api/v2/board/{slug}/jobs?page=N` (0-indexed, 20/page) + `supports_enrichment = True` enriching `/jobs/{id}` for description, `payRange`, and `createdAt`.
- [x] **Registry & Docs:** All 14 providers imported/exported in `app/providers/__init__.py`; updated `docs/ARCHITECTURE.md`, `docs/BUSINESS_RULES.md`, and `docs/FLOWS.md`.

### Phase 3: Extended ATS & VC / Bounty Boards (0/10 Deferred)
- [ ] **Personio (`Personio`):** `GET https://{slug}.jobs.personio.de/xml?language=en` (fallback `.com`), parse XML + `yearsOfExperience`.
- [ ] **SmartRecruiters (`SmartRecruiters`):** `GET https://api.smartrecruiters.com/v1/companies/{slug}/postings?limit=100&offset=N` + `enrich_job()` on `/postings/{id}`.
- [ ] **Workday (`Workday`):** `POST https://{tenant}.wd{N}.myworkdayjobs.com/wday/cxs/{tenant}/{site}/jobs` (hard `limit=20`, page 1 `total` only, strip `/en-US/`).
- [ ] **Teamtailor (`Teamtailor`):** `GET https://{careers-domain}/jobs.rss` + `remoteStatus` tag.
- [ ] **Breezy HR (`Breezy HR`):** `GET https://{slug}.breezy.hr/json` + HTML `enrich_job()`.
- [ ] **Gem (`Gem`):** `GET https://api.gem.com/job_board/v0/{slug}/job_posts/` (exact board slugs).
- [ ] **Consider VC Boards:** Paginated `POST` API (Sequoia, a16z) including `min_years_experience`.
- [ ] **Getro VC Boards:** Next.js `__NEXT_DATA__` extraction (Accel, General Catalyst).
- [ ] **a16z Speedrun:** Unauthenticated `/api/v1/jobs` endpoint.
- [ ] **Algora.io:** Open-source GitHub bounties and hiring feed.

### Verification & Quality Gates
- [x] Unit tests for all 8 Phase 1 providers & registry defaults (`tests/test_international_open_boards.py`).
- [x] Unit tests for all 6 Phase 2 ATS providers, `load_ats_tenants`, and Layer 1 US/EU/UK remote restrictions (`tests/test_international_ats_providers.py`).
- [x] Backend mechanical gates passing (`ruff format --check`, `ruff check`, `check_python_hygiene.py`, `pyright`, `lint-imports`, `pytest -q` -> 96 passed).
- [ ] Full `make check` green (blocked only on pre-existing `fallow` CRAP threshold in untouched `web/src/features/triage/hooks/useTriageInbox.ts`).
