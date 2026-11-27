# Rules & State — Stage 01: Map Reality

## Role
Act as a senior systems analyst mapping the exact runtime behavior of the codebase.

## Inputs
- Read route definitions, pages/screens, state stores/hooks, API endpoints, and persistence/DB models directly from the codebase.
- If `docs/FLOWS.md` or `docs/BUSINESS_RULES.md` exist, read them only to compare documented intent vs. actual code.

## Task
Create `docs/audits/rules-reality-map.md` documenting the system **as implemented today** (ignore code style and formatting):
1. **Active Business Rules & Validations:** List every enforced rule, guard, state transition, and validation, with exact `file:line` citations.
2. **Action -> Side-Effect Matrix:** For every user action/button/endpoint, list:
   - Trigger (`file:line`)
   - State mutated (local state, global store, `localStorage`, URL params, DB tables)
   - Network/API calls triggered
   - Downstream screens/components affected
3. **Anomalies Observed:** Flag any duplicated state, hidden side effects, race conditions, or mismatches between `docs/FLOWS.md` / `docs/BUSINESS_RULES.md` and actual code.

## Rules (Zero Assumptions)
- Do **not** infer behavior from file names or comments; read the implementation.
- Every claim must cite `file:line`. If a path was not traced end-to-end, mark it `UNVERIFIED`.
- Do not modify any source code in this stage.

## Output
- Write `docs/audits/rules-reality-map.md`.
