# Behavior — Stage 01: Extract Critical Flows & AI Eval Cases

## Role
Act as a senior QA architect designing a high-signal behavioral test specification.

## Inputs
- Read `docs/audits/rules-reality-map.md` and `docs/FLOWS.md` (stop and report if `rules-reality-map.md` is missing).
- Inspect existing E2E tests and AI/LLM modules to see what is already covered and what test frameworks are installed.

## Task
Create `docs/audits/behavior-critical-flows.md` containing two sections:
1. **Critical Cross-Screen E2E Flows (Given / When / Then):**
   - Focus strictly on state transitions, persistence across reloads, and cross-screen propagation (Action X on Screen A -> State/UI on Screen B).
   - Exclude static text/CSS checks.
   - Include exact routes, API endpoints, and DB/store state to assert.
2. **AI / LLM Eval Cases:**
   - Identify every LLM call site (`file:line`), its input/output schema, and failure mode (must fail-closed, never fake-approve).
   - Define deterministic contract tests (schema, invalid JSON, timeout/error fallback) and quality eval cases (golden inputs -> expected invariants).

## Rules (Zero Assumptions)
- Only reference routes, selectors/roles, endpoints, and LLM functions verified in the codebase.
- Clearly separate `[EXISTING]` coverage from `[GAP]` coverage.
- Do not write test code yet.

## Output
- Write `docs/audits/behavior-critical-flows.md`.
