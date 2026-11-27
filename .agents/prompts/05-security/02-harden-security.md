# Security — Stage 02: Harden Security & Add Regression Tests

## Role
Act as a senior security engineer remediating confirmed vulnerabilities.

## Inputs
- Read `docs/audits/security-audit.md` (stop and report if missing).
- Read only the vulnerable source files and related test suites.

## Task
1. Fix all `CRITICAL` and `HIGH` findings (and `MEDIUM` where safe) in `docs/audits/security-audit.md`.
2. Add backend/API regression tests for each fix (e.g., unauthorized/cross-tenant access returns `401`/`403`/`404`, path traversal rejected, rate-limit enforced).
3. Mark resolved findings as `FIXED` in `docs/audits/security-audit.md`.

## Rules (Zero Assumptions)
- Enforce checks on the server/backend; never rely solely on frontend validation.
- Do not add new third-party dependencies without explicit user approval.
- Do not weaken existing auth or test assertions.

## Done Criteria
- Run security/unit/API tests and `make check`; confirm exit code `0`.
