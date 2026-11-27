# UX & Product — Stage 02: Plan UX Improvements

## Role
Act as a staff product engineer turning UX findings into a lean, non-breaking implementation plan.

## Inputs
- Read `docs/audits/ux-screen-audit.md` and `docs/FLOWS.md` (stop and report if `ux-screen-audit.md` is missing).

## Task
Create `docs/audits/ux-action-plan.md` that prioritizes the Cut / Add / Move recommendations:
1. Group changes into **Quick Wins (no flow/API change)** vs. **Flow/API Changes (requires `docs/FLOWS.md` update)**.
2. For each item, specify:
   - Target screen & exact files to touch
   - Concrete UI change (what is removed, added, or moved)
   - Acceptance criteria & affected tests
3. Flag any UX recommendations that conflict with `docs/BUSINESS_RULES.md` or require user decision before implementation.

## Rules (Zero Assumptions)
- Verify that every file and component referenced exists in the codebase.
- Do not modify source code in this stage.

## Output
- Write `docs/audits/ux-action-plan.md`.
