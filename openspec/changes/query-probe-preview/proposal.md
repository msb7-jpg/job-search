# Proposal: Query Probe Preview & Rate-Limit Safeguards

**Created:** 2026-11-28T11:18:00-03:00

## Why

Users currently have no way to test a new search query in **Settings → Search Queries** before saving it and running a full multi-provider scrape. Adding overly broad, overly narrow, or typoed queries wastes full scrape cycles, while repeatedly probing live job boards (especially LinkedIn Guest API) without guardrails risks IP blocks or HTTP 429 rate limits.

## What Changes

- **Dry-run query probe endpoint (`POST /api/config/probe-query`):** Executes a lightweight, read-only single-query search against the target provider category (`jobs` → LinkedIn, `ats` → Gupy, `inhire` → InHire) without persisting jobs to SQLite, running LLM evaluation, or fetching detail pages (`enrich_job`).
- **Probe modal dialog from `SearchQueriesSection`:** Adds a compact **Test Query** button in the `SearchQueriesSection` header that opens a `QueryProbeDialog` modal (query input, target type selector, optional proxy toggle for LinkedIn, and **Test Query** action) displaying total opportunities returned, a small preview list of matching titles/companies, and latency without cluttering the main Settings view.
- **Rate-limit & block warnings + cooldown:**
  - Persistent warning banner in the probe UI explaining that repeated probes—especially against LinkedIn—can trigger temporary IP blocks or HTTP 429 rate limits.
  - Backend per-provider cooldown/rate-limit guard (e.g., minimum interval between probes + clear `429` feedback when upstream or local cooldown triggers) and frontend cooldown countdown on the **Test Query** button.

## Capabilities

### New Capabilities
- `query-probe-preview`: Lightweight, non-persisting single-query probe API and Settings UI with rate-limit warnings and cooldown safeguards.

### Modified Capabilities
<!-- No existing spec requirements are changing. -->

## Impact

- **Backend:**
  - `app/api/routers/config.py` & `app/api/schemas.py`: Add `POST /api/config/probe-query`, `ProbeQueryRequest`, and `ProbeQueryResponse`.
  - New lightweight probe service module (e.g., `app/providers/probe.py`) calling `buscar_vagas_linkedin_guest` (`max_paginas=1`), `buscar_vagas_gupy_por_query` (`max_paginas=1`), and `buscar_vagas_candidatas_inhire` with zero DB/LLM side effects.
- **Frontend:**
  - `web/src/features/settings/components/SearchQueriesSection.tsx` + new `QueryProbeDialog.tsx` modal + `web/src/api/mutations.ts` + `web/src/api/openapi.d.ts` (via `make gen-api-types`).
- **Docs & Tests:**
  - `docs/FLOWS.md`, `docs/ARCHITECTURE.md`, backend unit tests (`tests/`), and Playwright E2E coverage.
