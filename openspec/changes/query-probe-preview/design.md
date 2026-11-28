# Design: Query Probe Preview & Rate-Limit Safeguards

**Created:** 2026-11-28T11:20:00-03:00

## Context

See `proposal.md` for motivation. Currently, `Settings → Search Queries` (`SearchQueriesSection.tsx`) edits `queries_jobs`, `queries_ats`, and `termos_cargo_inhire` as plain multiline textareas, and providers (`LinkedInProvider`, `GupyProvider`, `InHireProvider`) only run inside full pipeline scrapes (`POST /api/runs/trigger`).

## Goals / Non-Goals

**Goals:**
- Provide fast, single-query dry-run feedback (< 5s typical) for `jobs` (LinkedIn), `ats` (Gupy), and `inhire` (InHire) without touching SQLite, LLM evaluation, or `search_config.json`.
- Surface clear, non-alarmist UX warnings about IP blocks / HTTP 429 rate limits and enforce a backend + frontend cooldown between consecutive probes.
- Keep `SearchQueriesSection.tsx` clean and scannable (per `.agents/prompts/04-ux-product/`): place the probe UI inside a modal `Dialog` (`QueryProbeDialog.tsx`) triggered by a **Test Query** button in the section header rather than adding an inline panel above the textareas.

**Non-Goals:**
- Running full Layer 1 / Layer 2 scoring or `enrich_job()` detail fetches during a probe.
- Probing `ciandt` or `fullstack` tenants (which fetch static company boards and filter locally; `inhire` probe covers title-term matching).
- Persisting probe history in SQLite.

## Decisions

1. **Single-page fetch (`max_paginas=1`) in `app/providers/probe.py`:**
   - Calling `buscar_vagas_linkedin_guest(..., max_paginas=1)` or `buscar_vagas_gupy_por_query(..., max_paginas=1)` fetches only the first page (up to ~10–25 results for LinkedIn, ~10 for Gupy) in a single HTTP request, minimizing both latency and upstream request volume.
   - *Alternative considered:* Running `Provider.search_jobs()` with full pagination (`max_paginas=10`). Rejected because 10x requests dramatically increases LinkedIn 429/IP-block risk for a simple sanity check.
2. **Respect current Settings filter toggles (or current saved `Settings`):**
   - Probe uses `get_settings()` (applying `apenas_remoto`, `senioridade_filtro`, `filtro_tempo`, `localizacao_linkedin`) and accepts an optional `use_proxy: bool = True` toggle for LinkedIn so users can test with/without proxy just like in `ScraperControlPage`.
3. **In-memory per-target cooldown guard (`10s` default) + HTTP `429`:**
   - A lightweight thread-safe timestamp map in `app/providers/probe.py` (configurable/resettable for unit tests) rejects rapid back-to-back probes for the same target within `PROBE_COOLDOWN_SECONDS` (e.g. `10` seconds) with HTTP `429` and `Retry-After` header.
   - Frontend mirrors the `cooldown_seconds` returned on success (and `Retry-After` on `429`) with a live countdown on the **Test Query** button.
4. **UX layout in `Settings → Search Queries` (per `.agents/prompts/04-ux-product`):**
   - Place a compact **Test Query** outline button in the `SearchQueriesSection` header that opens `QueryProbeDialog.tsx` (using `shadcn/ui` `Dialog`).
   - Inside the dialog: an amber warning callout (`Repeated probes—especially on LinkedIn—may trigger temporary rate limits or IP blocks. Probes fetch 1 page only and observe a 10s cooldown.`), target selector (`Job Boards (LinkedIn)` | `ATS (Gupy)` | `InHire Title`), query input, `Use Proxy` checkbox (shown for `jobs`), and **Test Query** button.
   - Results appear inside the dialog below the form with count badge, truncated/capped indicator (`10+` if page 1 is full), up to 5 preview rows, and an **Add to list** button if the query isn't already in the draft.

## Risks / Trade-offs

- **[Risk] LinkedIn Guest API returns 429 or blocks IP even on 1-page probe** → Mitigation: Default `use_proxy=True`, cap at `max_paginas=1`, enforce `10s` cooldown, and surface explicit warning + actionable error message (`Rate limited by provider; wait or toggle proxy`).
- **[Risk] InHire probe scans cached/remote tenant list which can take >10s** → Mitigation: Use a bounded `timeout` and note in the UI that InHire probes check configured tenant boards.
- **[Trade-off] Page-1-only count is a lower bound** → Mitigation: Return `is_truncated: bool` (e.g., `count >= page_size`) so the UI displays `10+ opportunities (first page)` rather than implying an exact global total.
