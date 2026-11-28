# Tasks

**Created:** 2026-11-28T11:21:30-03:00

## 1. Backend Query Probe Service & API

- [x] 1.1 Create `app/providers/probe.py` with `probe_single_query()` supporting `jobs` (`buscar_vagas_linkedin_guest`, `max_paginas=1`), `ats` (`buscar_vagas_gupy_por_query`, `max_paginas=1`), and `inhire` (`buscar_vagas_candidatas_inhire`), plus a thread-safe per-target `PROBE_COOLDOWN_SECONDS` guard raising `ProbeCooldownError(retry_after_seconds)`; verify with unit tests in `tests/test_query_probe.py`.
- [x] 1.2 Add `ProbeQueryRequest`, `ProbeQuerySampleSchema`, and `ProbeQueryResponse` to `app/api/schemas.py` and `POST /api/config/probe-query` to `app/api/routers/config.py` (returning HTTP 422 on blank query, HTTP 429 with `Retry-After` on cooldown/upstream rate limit, and zero SQLite writes); verify with FastAPI `TestClient` tests in `tests/test_query_probe.py`.
- [x] 1.3 Regenerate frontend API types via `make gen-api-types` and export derived types in `web/src/types.ts`; verify `bun run --cwd web typecheck` passes.

## 2. Frontend Probe UI & Rate-Limit Safeguards

- [x] 2.1 Add `PROBE_TARGET` constants in `web/src/lib/constants.ts` and `useProbeQuery()` mutation in `web/src/api/mutations.ts` handling 200 results and 429 `Retry-After` errors; verify `bun run --cwd web typecheck` passes.
- [x] 2.2 Create `web/src/features/settings/components/QueryProbeDialog.tsx` (`<= 200` lines, `shadcn/ui` `Dialog`, Preact Signals, TSDoc) with target selector, query input, `Use Proxy` toggle for `jobs`, persistent amber rate-limit/IP-block warning banner, **Test Query** button with live cooldown countdown, preview list (up to 5 items), and **Add to list** action; add a **Test Query** trigger button in `SearchQueriesSection.tsx`.
- [x] 2.3 Update `docs/FLOWS.md` and `docs/ARCHITECTURE.md` to document `POST /api/config/probe-query` and the Settings Query Probe workflow.

## 3. Integration & Quality Gates

- [x] 3.1 Add a Playwright E2E test (intercepting `POST /api/config/probe-query`) verifying opening the dialog via **Test Query**, the warning banner, probe result preview, cooldown state, and **Add to list** updating the Settings draft; verify `bunx --cwd web playwright test` passes for the new spec.
- [x] 3.2 Run `make check` and confirm exit code `0` across all Python and TypeScript gates.
