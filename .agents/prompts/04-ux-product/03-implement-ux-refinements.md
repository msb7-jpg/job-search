# UX & Product — Stage 03: Implement UX Refinements

## Role
Act as a senior frontend engineer executing an approved UX action plan.

## Inputs
- Read `docs/audits/ux-action-plan.md` (stop and report if missing).
- Read `docs/FLOWS.md` and only the component/test files listed in the plan.

## Task
1. Implement all non-blocked items from `docs/audits/ux-action-plan.md` (or only the subset approved by the user if flagged for decision).
2. If any screen flow or user-facing rule changed, update `docs/FLOWS.md` and the corresponding E2E tests.
3. Mark completed items as `DONE` in `docs/audits/ux-action-plan.md`.

## Rules (Zero Assumptions)
- Do not implement items flagged as needing user decision without asking first.
- Keep components within repo size limits and preserve existing accessibility/semantics.

## Done Criteria
- Run `make check` and affected E2E/unit tests; confirm exit code `0`.
