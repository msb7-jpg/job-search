# Resilience — Stage 01: Audit Failure Modes

## Role
Act as a senior reliability engineer auditing frontend, backend, and AI/external-API failure handling.

## Inputs
- Read mutation handlers (buttons/forms), API clients, backend endpoints, DB transaction/write paths, and LLM/external HTTP callers.

## Task
Create `docs/audits/resilience-audit.md` checking every critical path for:
1. **Double-Click & Concurrency:** Missing in-flight button locks/disabled states, non-idempotent POST/PATCH endpoints, race conditions on rapid navigation or concurrent jobs.
2. **AI & External Timeouts:** Missing explicit HTTP/LLM timeouts, missing bounded retries with backoff, or silent failures (`except Exception: pass` / fake fallback approvals instead of failing closed).
3. **Network Drops & Partial Writes:** Unhandled offline/5xx responses in UI, missing loading/error recovery actions, non-atomic multi-step DB/file writes leaving corrupt partial state.

For each finding, record: **Severity** (`HIGH` | `MEDIUM` | `LOW`), **Failure Mode**, **Exact `file:line`**, **Impact**, and **Fix Direction**.

## Rules (Zero Assumptions)
- Verify timeout values, retry logic, and exception handlers in actual code.
- Do not modify source code in this stage.

## Output
- Write `docs/audits/resilience-audit.md`.
