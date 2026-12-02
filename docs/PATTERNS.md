# Engineering Patterns & Doc Standard (`job-search`)

Mandatory code patterns and documentation layout. For hard bans and mechanical gates, see [`GEMINI.md`](../GEMINI.md), [`app/api/AGENTS.md`](../app/api/AGENTS.md), and [`web/AGENTS.md`](../web/AGENTS.md). For domain invariants, see [`docs/BUSINESS_RULES.md`](BUSINESS_RULES.md).

---

## 1. Backend Patterns (Python 3.14 + FastAPI + SQLite)

- **Repository Delegation:** Keep SQLAlchemy `select(...)` and mutations in `app/db/` repository modules (`ingest_repo.py`, `jobs_repo.py`, `runs_repo.py`, `tailor_repo.py`); routers in `app/api/routers/*.py` stay thin and inject `Annotated[Session, Depends(get_db_session)]`.
- **Background Execution:** Use `ThreadPoolExecutor` and `BackgroundRunManager` (`app/api/run_manager.py`) for async jobs and SSE streaming — no Celery, Redis, or Alembic.
- **Dynamic Config:** Read queries, skills, scoring rules, and `blacklisted_companies` from `UserSearchConfig` (`app/core/user_config.py`) and candidate data from `MasterProfile` (`app/models/profile.py`).
- **Shared LLM & PDF Infra:** Use `app/llm/client.py` for OpenAI-compatible HTTP calls/JSON extraction and `render_html_to_pdf()` (`app/shared/pdf.py`) for Chromium PDF rendering; use `TailoredDiff` + `verify_tailored_diff()` (`app/tailor/service.py`) + `render_tailored_resume_pdf()` (`app/tailor/renderer.py`).
- **Complexity & Hygiene:** Ruff enforces `C901` (`max-complexity = 10`), `PLR0911`, and `S110`; `scripts/check_python_hygiene.py` enforces `<= 300` lines on every Python file (zero exclusions), `<= 15` public methods/class, `<= 50` statements/function, zero single-letter variables, and zero cross-module private imports.

---

## 2. Frontend Patterns (React 19 + TypeScript + Vite + Bun)

See [`web/AGENTS.md`](../web/AGENTS.md) for package manager (`bun`), file-size caps (`<= 120` orchestrators / `<= 200` UI components), Preact Signals rules, TSDoc, and shadcn-first workflow.

- **OpenAPI-Typed Services (`web/src/services/`):** Wrap `apiFetch`, `readSseStream`, and `buildApiUrl` (all typed against `paths` in `web/src/api/openapi.d.ts`) inside domain service functions (`jobsService`, `runsService`, `configService`, `profileService`, `tailorService`). Never call `apiFetch` or reference `/api/...` endpoints outside `web/src/services/`.
- **TanStack Query v5 (`web/src/api/queries.ts`, `web/src/api/mutations.ts`):** Define every query via `queryOptions(...)` calling `services/*` paired with hierarchical key factories (`jobKeys`, `runKeys`, `configKeys`, `profileKeys`), and co-locate `useQuery(...)` with the consuming component/section rather than aggregating unrelated queries in a page-level hook. Place all `useMutation` hooks in `web/src/api/mutations.ts` (or domain mutation modules) with surgical `invalidateQueries` in the hook's `onSuccess` and UI side effects at the `.mutate(...)` call site. Keep feature hooks (`src/features/*/hooks/*.ts`) single-concern (`<= 120` lines) by extracting pure helpers into plain `.ts` modules.
- **TanStack Table v8 (`web/src/components/DataTable.tsx`):** Use the generic `<DataTable columns={...} data={...} />` wrapper with typed `ColumnDef<TData>[]`.
- **Cross-Component Signals (`web/src/state/signals.ts`):** Store active tab, selected job ID, Review Studio modal ID, SSE log buffer, and toast state in signals.
- **Hooks & Drag-and-Drop:** Prefer `@reactuses/core` (`useDebounce`, `useEventListener`) over custom effects; configure `@dnd-kit` `PointerSensor` with `activationConstraint: { distance: 6 }`.
- **Visual Design System ("Minimalist Light-Green AI SaaS"):** `Geist Variable` (`--font-sans`), `Geist Mono Variable` (`--font-mono`), `#FAFAFA` canvas, `#FFFFFF` cards, `1px` `border-zinc-200`, `#09090B` ink, `emerald-50`/`emerald-200`/`emerald-600` accents, `lucide-react` icons exclusively.

---

## 3. Documentation Standard

All repository documentation follows this canonical layout (English only, single source of truth per concern):

| Location | Naming Pattern | Purpose |
| --- | --- | --- |
| `docs/<UPPER_SNAKE_CASE>.md` | `ARCHITECTURE.md`, `BUSINESS_RULES.md`, `FLOWS.md`, `PATTERNS.md`, `DECISIONS.md` | Living canonical system docs |
| `docs/adr/<NNNN>-<kebab-case>.md` | `0001-local-first-monolith-over-distributed-planes.md` | Milestone Architecture Decision Records |
| `docs/plans/<kebab-case>.md` | `chrome-clipper.md` | Pre-code feature specs |
| `docs/reports/phase-<n>.md` | `phase-1.md` | Historical milestone reports |
| `AGENTS.md` / `GEMINI.md` | `GEMINI.md` (root), `AGENTS.md` (root pointer & scoped dirs) | Agent contracts & mechanical gates |
