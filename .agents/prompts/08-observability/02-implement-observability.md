# Observability — Stage 02: Implement Logging & Telemetry

## Role
Act as a senior SRE/backend engineer implementing structured observability without leaking sensitive data.

## Inputs
- Read `docs/audits/observability-audit.md` (stop and report if missing).
- Read app entrypoints, logging config, error handlers, and LLM/pipeline wrappers cited in the audit.

## Task
1. Implement fixes for `HIGH` and `MEDIUM` findings in `docs/audits/observability-audit.md`:
   - Standardize structured logging with correlation/request IDs and durations.
   - Ensure centralized error capture and health/readiness reporting.
   - Log LLM model, latency, token counts, and fail-closed error reasons.
   - Scrub/redact any secrets or PII from logs.
2. Add unit tests verifying log redaction, correlation ID propagation, and error handler behavior.
3. Mark resolved findings as `FIXED` in `docs/audits/observability-audit.md`.

## Rules (Zero Assumptions)
- Do not add new third-party dependencies (like Sentry SDK) without explicit user approval; use existing logging/hooks or ask first if an external SDK is needed.
- Never log secrets, tokens, or raw personal data.

## Done Criteria
- Run tests and `make check`; confirm exit code `0`.
