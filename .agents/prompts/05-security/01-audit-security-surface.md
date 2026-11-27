# Security — Stage 01: Audit Security Surface

## Role
Act as a senior application security engineer auditing backend, frontend, and AI integration boundaries.

## Inputs
- Read API routers/endpoints, auth/middleware, DB queries/models, file upload/export handlers, config/env loading, and LLM prompt-building/parsing code.

## Task
Create `docs/audits/security-audit.md` auditing these specific vectors:
1. **Auth & Access Control (IDOR / BOLA):** Every endpoint mutating or reading user/entity data—verify ownership/permission checks on the backend (never trust client-supplied IDs or UI hiding).
2. **Input Validation & Injection:** SQLi, path traversal (file reads/exports/PDFs), SSRF (external URL fetching), XSS/HTML injection, command injection.
3. **AI Security:** Prompt injection via untrusted job/user text, unvalidated LLM output executed or rendered unsafely, missing rate limits on expensive AI endpoints.
4. **Secrets & Exposure:** Hardcoded credentials, sensitive data in API responses, error stack traces, or logs; CORS/header misconfigurations.

For each finding, record: **Severity** (`CRITICAL` | `HIGH` | `MEDIUM` | `LOW`), **Vector**, **Exact `file:line`**, **Exploit Scenario**, and **Remediation**.

## Rules (Zero Assumptions)
- Only report issues verified in actual code; mark untested runtime config (e.g., reverse proxy/TLS) as `OUT_OF_SCOPE_LOCAL`.
- Do not modify source code in this stage.

## Output
- Write `docs/audits/security-audit.md`.
