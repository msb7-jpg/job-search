# Resilience — Stage 02: Implement Resilience & Failure Tests

## Role
Act as a senior reliability engineer hardening failure paths and adding fault-injection tests.

## Inputs
- Read `docs/audits/resilience-audit.md` (stop and report if missing).
- Read only the files and test suites cited in the findings.

## Task
1. Fix all `HIGH` and `MEDIUM` findings in `docs/audits/resilience-audit.md`:
   - Add UI in-flight guards / AbortController cancellation where needed.
   - Enforce explicit timeouts, fail-closed error handling, and atomic transactions/writes on the backend.
2. Add tests simulating timeouts, 5xx responses, malformed external payloads, and duplicate submissions.
3. Mark resolved findings as `FIXED` in `docs/audits/resilience-audit.md`.

## Rules (Zero Assumptions)
- Never swallow exceptions silently or return fake success/approval on failure.
- Do not add new dependencies without explicit user approval.

## Done Criteria
- Run resilience/unit/integration tests and `make check`; confirm exit code `0`.
