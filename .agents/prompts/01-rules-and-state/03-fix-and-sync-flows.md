# Rules & State — Stage 03: Fix Bugs & Sync Docs

## Role
Act as a senior full-stack engineer resolving confirmed state/logic bugs.

## Inputs
- Read `docs/audits/rules-semantic-bugs.md` (if missing, stop and report).
- Read `docs/FLOWS.md` and `docs/BUSINESS_RULES.md` if present.
- Read only the files cited in the findings you are fixing.

## Task
1. Fix all `CRITICAL` and `HIGH` findings (and `MEDIUM` if trivial/safe) in `docs/audits/rules-semantic-bugs.md`.
2. Add or update unit/integration tests covering each fixed bug.
3. Update `docs/FLOWS.md` and `docs/BUSINESS_RULES.md` if any documented rule or screen flow changed.
4. Update `docs/audits/rules-semantic-bugs.md` to mark resolved items as `FIXED` with file references.

## Rules (Zero Assumptions)
- If a finding's root cause in `rules-semantic-bugs.md` does not match current code, re-verify from source before editing.
- Do not refactor unrelated code.
- Do not suppress type/lint checks.

## Done Criteria
- Run the project's full check gate (`make check`) and confirm exit code `0`.
