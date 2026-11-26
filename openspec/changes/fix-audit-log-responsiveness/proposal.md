# Proposal

## Why

On the Rejection Audit Log page (`RejectionAuditPage`), long `Reason` text overflows horizontally out of its table cell and renders underneath the `Rescue` and `Blacklist` action buttons, making rows unreadable and buttons visually overlapped. Additionally, verbose `Discard Layer` labels (such as `LLM Judge Semântico (IA)` and `Camada 1 - Heurística de Senioridade`) consume excessive horizontal space, and the page header/table layout lacks responsive sizing on narrower viewports.

## What Changes

- Fix text wrapping and column sizing in the Rejection Audit Log table (`columns.tsx`) so `Role & Company` and `Reason` wrap cleanly within their cells and never overlap the `actions` column.
- Simplify displayed `Discard Layer` badge labels in the UI via a compact display-label mapping (e.g., `LLM Judge`, `Title Filter`, `Pre-filter`, `Seniority`, `Location`, `Keywords`) while preserving the full raw layer string in a hover tooltip and keeping backend/DB values unchanged so existing layer substring filtering remains compatible.
- Improve responsive layout on `RejectionAuditPage` (full-width filter input on small screens, responsive table container/column sizing, and non-shrinking action buttons).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `dashboard-ui`: Add requirements for responsive Rejection Audit Log table layout (non-overlapping wrapping cells and responsive filter/action controls) and simplified `Discard Layer` badge labels.

## Impact

- `web/src/features/rejections/columns.tsx`: Update column cell wrapping, width constraints, action cell alignment, and discard layer label formatting.
- `web/src/features/rejections/RejectionAuditPage.tsx`: Improve responsive layout for the header filter and table wrapper; update filter placeholder hint if helpful.
- No backend, database schema, or API contract changes; no new dependencies.
