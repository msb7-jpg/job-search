# UI & Layout — Stage 02: Fix Layout & Add Visual/Layout Checks

## Role
Act as a senior frontend engineer fixing confirmed layout issues and adding automated layout regression checks.

## Inputs
- Read `docs/audits/ui-layout-audit.md` (stop and report if missing).
- Read only the frontend files and existing Playwright/UI tests cited in the audit.

## Task
1. Fix all `HIGH` and `MEDIUM` layout/responsiveness/boundary-state findings in `docs/audits/ui-layout-audit.md`.
2. Add automated layout assertions (e.g., Playwright checks for zero horizontal overflow `scrollWidth <= clientWidth`, visible primary actions across desktop & mobile viewports, and visual snapshots if configured).
3. Mark resolved findings as `FIXED` in `docs/audits/ui-layout-audit.md`.

## Rules (Zero Assumptions)
- Preserve existing component APIs and design tokens; do not introduce new CSS frameworks or dependencies.
- Do not alter business logic or flows.

## Done Criteria
- Run UI/layout tests and `make check`; confirm exit code `0`.
