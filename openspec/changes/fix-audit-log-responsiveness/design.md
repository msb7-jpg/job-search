# Design

## Context

See `proposal.md` for motivation. Currently:
- `TableCell` in `web/src/components/ui/table.tsx` applies `whitespace-nowrap` by default.
- `web/src/features/rejections/columns.tsx` renders `<p className="max-w-md text-xs text-zinc-600">` for `Reason` and `<div className="max-w-xs">` for `Role & Company` without overriding `whitespace-nowrap`, causing long single-line text to overflow horizontally under the `actions` column (`Rescue` and `Blacklist company` buttons).
- Backend pipeline layers write Portuguese strings to `discard_layer` (`LLM Judge Semântico (IA)`, `Camada 0 - Filtro Flexível de Título`, `Camada 1 - Pré-Filtro Heurístico`, `Camada 1 - Heurística de Senioridade`, `Camada 1 - Heurística de Local/Modelo`, `Camada 1 - Score de Keywords`).

## Goals / Non-Goals

**Goals:**
- Eliminate all text-to-button overlap in `RejectionAuditPage` across desktop, tablet, and mobile viewports.
- Display short, scannable `Discard Layer` badge labels while keeping full details accessible via tooltip.
- Keep `RejectionAuditPage.tsx` under 120 lines and `columns.tsx` under 200 lines per `GEMINI.md`.

**Non-Goals:**
- Modifying backend `camada_descarte` strings in `app/` or migrating existing SQLite `job_evaluations.discard_layer` rows.
- Changing shared `TableCell` defaults in `web/src/components/ui/table.tsx` (scoped to `rejections/columns.tsx` so other tables are unaffected).

## Decisions

1. **Override `whitespace-normal` in `rejections/columns.tsx` rather than modifying `ui/table.tsx`**:
   - *Rationale*: `ui/table.tsx` is a generated shadcn primitive used across the app. Adding `whitespace-normal break-words` on the `Role & Company` and `Reason` cell containers (plus `min-w-[200px] max-w-md` on `Reason` and `min-w-[180px] max-w-xs` on `Role & Company`) fixes wrapping locally without risking regressions in other tables.
   - *Actions & Badge columns*: Keep `whitespace-nowrap` on `Discard Layer` and `actions` (`shrink-0`) so buttons stay aligned on one line and never wrap awkwardly.

2. **Map `discard_layer` to concise labels in the UI**:
   - *Rationale*: Changing backend strings would require a DB migration for existing rows and updating backend tests (`tests/test_provider_strategy.py`). Mapping in `columns.tsx` via a small pure helper (`formatDiscardLayer(rawLayer: string): string`) keeps all existing data and `discard_layer` substring API filtering intact.
   - *Mapping table*:
     - Matches `LLM Judge` -> `LLM Judge`
     - Matches `Título` -> `Title Filter`
     - Matches `Pré-Filtro` -> `Pre-filter`
     - Matches `Senioridade` -> `Seniority`
     - Matches `Local/Modelo` -> `Location`
     - Matches `Keywords` -> `Keywords`
     - Fallback -> raw string (or `llm_status` / `Rejected`).
   - *Tooltip*: Pass `title={rawLayer}` to the `Badge` so users can inspect the exact layer name on hover.

3. **Responsive page header and table controls**:
   - Change the layer filter `Input` width from fixed `w-64` to `w-full sm:w-64` in `RejectionAuditPage.tsx` so it stacks cleanly on mobile.
   - Ensure `DataTable`'s search bar (`DataTable.tsx` or wrapper) and horizontal scroll (`overflow-x-auto` in `Table`) work cleanly on narrow viewports without overlapping `Rescue` / `Ban` buttons.

## Risks / Trade-offs

- [New backend discard layer string added later] → Helper falls back gracefully to the raw string.
- [User filters by simplified label like "Seniority" vs Portuguese "Senioridade"] → Updating the filter placeholder in `RejectionAuditPage.tsx` (e.g., `"Filter by layer (e.g. LLM, Senioridade)..."`) guides the user; if needed in the future, client-side or backend alias mapping can be added, but is out of scope here.
