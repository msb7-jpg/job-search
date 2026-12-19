# System Architecture (`job-search`)

`job-search` is a **local-first monolith** for scraping, deduplicating, filtering, LLM-judging, triaging, tracking, and AI-tailoring resumes for tech job listings.

---

## 1. Tech Stack

| Layer | Technology |
| --- | --- |
| **Backend Runtime** | Python 3.14, FastAPI, Uvicorn |
| **Persistence** | SQLite (`app/data/job_search.db`, WAL mode) + SQLAlchemy 2.0 (`Mapped[]`, `create_all`, no Alembic) |
| **Validation & Config** | Pydantic v2, `pydantic-settings`, JSON files (`search_config.json`, `master_profile.json`) |
| **Background Execution** | `ThreadPoolExecutor` + `BackgroundRunManager` (`app/api/run_manager.py`) + Server-Sent Events (SSE) |
| **AI / LLM** | OpenAI-compatible HTTP client (`LLM_BASE_URL`) for Layer 2 Judging, Resume Parsing, `TailoredDiff`, and Outreach DMs |
| **PDF Rendering** | Jinja2 multi-template registry (`jakes.html.j2` default, `modern.html.j2`, `qualified_jobs.html.j2`, `rejected_jobs.html.j2`) + Headless Chromium (`app/shared/pdf.py`) + `pypdf` |
| **Frontend** | React 19, TypeScript (~5.8), Vite 6, **Bun** (mandatory package manager/runner) |
| **Frontend State & Data** | TanStack Query v5 (`queryOptions`), Preact Signals (`@preact/signals-react`), `@dnd-kit`, TanStack Table v8 |
| **UI & Styling** | Tailwind CSS v4, `shadcn/ui` (Radix UI), `lucide-react`, Geist Variable & Geist Mono Variable |
| **Quality Gates (`make check`)** | `ruff`, `check_python_hygiene.py`, `pyright`, `import-linter`, `pytest`, `tsc`, `eslint`, `fallow` |

---

## 2. Repository Structure

```text
job-search/
├── proxy_pool/               # Standalone reactive proxy rotator (rotator, pool_ops, replenish, validator, cache, telemetry, client, record, sources)
├── app/
│   ├── api/                  # FastAPI app, deps, schemas, SSE run_manager, routers/
│   │   └── routers/          # jobs, clip, outreach, runs, config, profile, tailor, cover_letter
│   ├── core/                 # Settings, logging, UserSearchConfig (search_config.json)
│   ├── data/                 # SQLite DB, search_config.json, master_profile.json, resumes/
│   ├── db/                   # SQLite WAL engine, ORM models, dedup, ingest/jobs/runs/tailor/clip repositories
│   ├── exporters/            # Jinja2-backed qualified/rejected job PDF & Markdown report exporters
│   ├── llm/                  # Shared OpenAI-compatible HTTP client, health check, JSON extraction & job clipper parser
│   ├── matchers/             # Keyword scoring, concurrent fail-closed LLM Judge & advisory clip_insights
│   ├── models/               # Pydantic models, StrEnums & MasterProfile domain/persistence
│   ├── outreach/             # Recruiter outreach repository & LLM DM drafting service
│   ├── profiles/             # Default profile schema & scoring rules
│   ├── providers/            # Strategy + Registry scrapers (LinkedIn, Gupy, GeekHunter, InHire, FullStack, GitHub Vagas, Get on Board, Jobicy, 4 JSON ATSs via ats_common) & dry-run probe.py
│   ├── shared/               # Layer 1 pre-filter classifiers, blocklists, HTML->Markdown, language detection, Chromium PDF helper
│   ├── tailor/               # LLM resume parser, TailoredDiff, cover_letter, filename, ATS scoring, verifier, PDF renderer
│   ├── pipeline.py           # Concurrent scrape -> SQLite upsert -> Layer 1/2 -> optional PDF
│   └── main.py               # CLI entrypoint (run, rejudge, export-pdf)
├── extension/                # Manifest V3 Chrome Extension (Tailwind CSS v4 + LinkedIn Jobs auto-extractor -> extension/dist/)
├── web/
│   └── src/
│       ├── api/              # openapi.d.ts, queryOptions, mutations
│       ├── components/       # Shared UI (DataTable, FormattedDescription, ToastBanner, ui/)
│       ├── features/         # Feature folders: triage, tracker, rejections, review, scraper, profile, settings, paste-job
│       ├── lib/              # Named constants & utilities
│       ├── services/         # OpenAPI-typed apiFetch/SSE client & domain service modules
│       └── state/            # Preact Signals & URL sync
├── packages/
│   ├── eslint-plugin-component-exports/             # Enforces component-only + *Props exports in UI files
│   └── eslint-plugin-no-untyped-string-comparison/  # Custom TS type-checked ESLint rule
├── openspec/                 # Spec-driven capability specs & active/archived changes
├── docs/                     # Living canonical docs (ARCHITECTURE, BUSINESS_RULES, FLOWS, PATTERNS, DECISIONS, adr/)
├── scripts/                  # Mechanical hygiene scripts (check_python_hygiene.py)
└── tests/                    # Pytest suite
```

---

## 3. Frontend ↔ Backend ↔ Database Communication

### 3.1 Serving & Proxy Topology
- **Development (`make api` + `make web`):** Vite dev server (`:5173`) serves React and proxies `/api/*` requests to FastAPI (`:8000`). CORS allows `:5173`, `:4173`, and `chrome-extension://*` origins for the local Chrome Clipper extension (`make build-ext` → `extension/dist/`).
- **Production (`make serve`):** FastAPI serves the built `web/dist/` static assets (`/assets/*`) and falls back non-API paths to `web/dist/index.html` (SPA routing).

### 3.2 Typed API Contract Pipeline
1. FastAPI routers (`app/api/routers/*.py`) declare explicit Pydantic v2 `response_model` schemas (`app/api/schemas.py`).
2. `make gen-api-types` generates `web/src/api/openapi.d.ts` directly from FastAPI's OpenAPI schema.
3. `web/src/types.ts` derives frontend types from `openapi.d.ts` (never hand-written).
4. `apiFetch` (`web/src/services/client.ts`) and `readSseStream` (`web/src/services/sse.ts`) are typed directly against `paths` in `openapi.d.ts`, validating paths, HTTP methods, path/query params, request bodies, and JSON responses.
5. Domain service modules (`web/src/services/*Service.ts`) wrap `apiFetch`, `readSseStream`, `buildApiUrl`, and `EventSource` so no raw endpoints leak into queries, mutations, or features.
6. TanStack Query v5 (`web/src/api/queries.ts`, `mutations.ts`) consumes `services/*` exclusively with hierarchical key factories and surgical invalidation.

### 3.3 Real-Time Pipeline Streaming (SSE)
- `POST /api/runs/trigger` and `POST /api/runs/rejudge` launch work in a background thread via `BackgroundRunManager` (`app/api/run_manager.py`).
- A custom logging handler pushes formatted log lines to per-run subscriber queues and persists `logs_text` on `ScrapeRunRow`.
- `GET /api/runs/{run_id}/stream` streams SSE events consumed by `EventSource` in `web/src/features/scraper/hooks/`.

### 3.4 Persistence & Module Boundaries
- **SQLite WAL (`app/db/`):** 6 core tables (`jobs`, `job_evaluations`, `applications`, `tailored_resumes`, `scrape_runs` with `config_snapshot_json`, `scrape_query_stats` with `provider`/`location`/`status`) with `PRAGMA journal_mode=WAL` and `PRAGMA foreign_keys=ON`, split by responsibility across `engine.py`, `orm.py`, `dedup.py`, `ingest_repo.py`, `jobs_repo.py`, `runs_repo.py`, and `tailor_repo.py`.
- **JSON Config Stores:** `app/data/search_config.json` (`UserSearchConfig`) and `app/data/master_profile.json` (`MasterProfile`).
- **Enforced Boundaries (`import-linter` in `pyproject.toml`):**
  - `proxy_pool` cannot import `app`.
  - Strict 9-layer modular monolith (`app.api | app.main` → `app.pipeline` → `app.matchers | app.tailor | app.outreach | app.exporters` → `app.providers` → `app.db | app.llm` → `app.core` → `app.shared` → `app.models` → `app.profiles`), forbidding upward imports and cross-domain imports between peer domains.
