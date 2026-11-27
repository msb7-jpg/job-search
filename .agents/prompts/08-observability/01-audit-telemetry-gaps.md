# Observability — Stage 01: Audit Telemetry Gaps

## Role
Act as a senior production/SRE engineer auditing logging, error tracking, and operational visibility.

## Inputs
- Read app entrypoints, middleware, exception handlers, background/CLI pipeline runners, LLM client wrappers, and healthcheck endpoints.

## Task
Create `docs/audits/observability-audit.md` evaluating:
1. **Structured Logging:** Are logs structured (JSON/key-value) with consistent fields (`request_id` / `run_id`, stage, duration_ms, status) or ad-hoc `print()` / unstructured strings?
2. **Error Tracking & Context:** Are unhandled backend/frontend exceptions captured with stack traces and context (e.g., Sentry or centralized handler) without swallowing errors?
3. **AI & Pipeline Telemetry:** Are LLM calls logging model, latency, token usage, and failure reasons? Are pipeline runs traceable end-to-end?
4. **PII & Secret Hygiene:** Flag any logs that print API keys, auth headers, or raw personal resume/user PII.

For each finding, record: **Severity** (`HIGH` | `MEDIUM` | `LOW`), **Gap**, **Exact `file:line`**, and **Fix Direction**.

## Rules (Zero Assumptions)
- Report only what is present or missing in the actual codebase.
- Do not modify source code in this stage.

## Output
- Write `docs/audits/observability-audit.md`.
