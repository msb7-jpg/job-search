# Tasks

## 1. Table Cell Wrapping & Simplified Discard Layer Labels

- [ ] 1.1 Add a `formatDiscardLayer` helper in `web/src/features/rejections/columns.tsx` to map verbose `discard_layer` strings (`LLM Judge Semântico (IA)`, `Camada 0 - Filtro Flexível de Título`, `Camada 1 - Pré-Filtro Heurístico`, `Camada 1 - Heurística de Senioridade`, `Camada 1 - Heurística de Local/Modelo`, `Camada 1 - Score de Keywords`) to concise badge labels (`LLM Judge`, `Title Filter`, `Pre-filter`, `Seniority`, `Location`, `Keywords`) with the raw layer string passed to `Badge` `title` for hover inspection; verify `columns.tsx` stays `<= 200` lines and `bun run typecheck` passes.
- [ ] 1.2 Fix cell wrapping and column sizing in `web/src/features/rejections/columns.tsx` by applying `whitespace-normal break-words` on `Role & Company` (`min-w-[180px] max-w-xs`) and `Reason` (`min-w-[200px] max-w-md`), and `whitespace-nowrap shrink-0` on `Discard Layer` and `actions`; verify visually in the browser that `Reason` text no longer overlaps `Rescue` or `Blacklist company` buttons.

## 2. Responsive Audit Log Layout & Full Gate Verification

- [ ] 2.1 Update `web/src/features/rejections/RejectionAuditPage.tsx` so the layer filter `Input` uses responsive width (`w-full sm:w-64`) and verify `RejectionAuditPage.tsx` stays `<= 120` lines and renders cleanly on both desktop and narrow mobile viewports without clipped controls or overlapping buttons.
- [ ] 2.2 Run `make check` and verify it exits `0` with no warnings or suppressed checks.
