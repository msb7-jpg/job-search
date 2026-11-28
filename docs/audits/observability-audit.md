# Observability & Telemetry Audit

**Scope:** Logging, error tracking, AI/pipeline telemetry, healthchecks, and PII/secret hygiene across `app/` and `web/src/`.  
**Audit Date:** 2026-11-28  
**Methodology:** Static inspection of entrypoints, middleware, exception handlers, background/CLI runners, LLM wrappers, providers, and frontend error boundaries.

---

## Executive Summary

| Area | Current State | Highest Severity |
| :--- | :--- | :--- |
| **1. Structured Logging** | Unstructured plain-text `stdout` logs; no `request_id`/`run_id`/`stage`/`duration_ms`; ad-hoc `print()` in smoke script; no HTTP access logging. | **HIGH** |
| **2. Error Tracking & Context** | No global FastAPI exception handler or Sentry; silent `except Exception` blocks in LLM health/JSON parsing and ATS fetchers; no React `ErrorBoundary` or frontend error reporting. | **HIGH** |
| **3. AI & Pipeline Telemetry** | LLM calls drop `usage` tokens, latency, and non-200 status details; `BackgroundRunManager` `run_id` is disconnected from `ScrapeRunRow.id`; CLI runs & `rejudge` do not persist logs. | **HIGH** |
| **4. PII & Secret Hygiene** | No current logs print `llm_api_key`, `Authorization`, `email`, or `phone`; however, no log redaction filter exists and raw `exc` strings are forwarded to logs/HTTP errors. | **LOW** |

---

## 1. Structured Logging

### 1.1 Unstructured plain-text logger without correlation or timing fields — **FIXED**
- **Severity:** `HIGH`
- **Status:** `FIXED` (`app/core/logging.py` now provides `StructuredFormatter`, `SensitiveDataFilter`, `log_context`, and `timed_stage` emitting single-line JSON with `request_id`, `run_id`, `stage`, `duration_ms`, and `event` fields.)
- **Gap:** `setup_logger()` configures a plain-text `logging.Formatter` (`"%(asctime)s [%(levelname)s] %(name)s: %(message)s"`) writing to `sys.stdout`. There is no JSON/key-value structured formatter, and log records lack standard operational fields (`request_id`, `run_id`, `stage`, `duration_ms`, `status`, `provider`). `BackgroundRunManager` overrides this with a second plain-text formatter (`"%(asctime)s | %(levelname)-7s | %(message)s"`).
- **Exact Location:**
  - `app/core/logging.py:11-18`
  - `app/api/run_manager.py:20`
- **Fix Direction:** Introduce a structured formatter (JSON for non-TTY/API or `key=value` / JSON lines) backed by `contextvars` (`request_id`, `run_id`, `stage`) so every log record emitted by HTTP handlers, background threads, and providers automatically carries correlation IDs and timing metadata.

### 1.2 No HTTP request/response middleware or access telemetry — **FIXED**
- **Severity:** `HIGH`
- **Status:** `FIXED` (`app/api/main.py` now registers `request_context_middleware` with `X-Request-ID` propagation and `duration_ms` access logs, plus `/api/health/ready` checking SQLite.)
- **Gap:** `create_app()` registers only `CORSMiddleware` and API routers. There is no request-ID middleware, no HTTP access log recording method, path, status code, and `duration_ms`, and `/api/health` is a static `{"status": "ok"}` stub that does not probe SQLite or LLM availability.
- **Exact Location:**
  - `app/api/main.py:12-43`
- **Fix Direction:** Add an ASGI/HTTP middleware that assigns/propagates `X-Request-ID` into a `contextvars.ContextVar`, measures `time.perf_counter()` latency, and emits one structured access log per request (excluding noisy static asset/SSE keepalive frames). Optionally add `/api/health/ready` checking SQLite connectivity.

### 1.3 Ad-hoc `print()` calls in LLM smoke utility — **FIXED**
- **Severity:** `LOW`
- **Status:** `FIXED` (`app/matchers/llm_smoke.py` now uses `logger.info` / `logger.error`.)
- **Gap:** `executar_teste_llm()` uses 13 `print()` statements instead of `app.core.logging.logger`, bypassing log levels, timestamps, and any structured sink.
- **Exact Location:**
  - `app/matchers/llm_smoke.py:15-26`
  - `app/matchers/llm_smoke.py:41-43`
  - `app/matchers/llm_smoke.py:57-61`
- **Fix Direction:** Replace `print()` calls with `logger.info` / `logger.error` (or structured CLI output helpers) so smoke-test diagnostics follow the same logging pipeline.

### 1.4 Direct `logging.getLogger("job_search")` call instead of shared logger — **BY DESIGN**
- **Severity:** `LOW`
- **Status:** `BY DESIGN` (`app.shared` is layered below `app.core` in `pyproject.toml` `import-linter` contracts and cannot import `app.core.logging`; using `logging.getLogger("job_search")` resolves the same configured logger instance.)
- **Gap:** `app/shared/pdf.py` retrieves `logging.getLogger("job_search")` directly rather than importing `logger` from `app.core.logging`. If `pdf.py` is imported before `app.core.logging`, the logger will not yet be configured with handlers/level.
- **Exact Location:**
  - `app/shared/pdf.py:8`
- **Fix Direction:** Import `from app.core.logging import logger` consistently across all modules.

---

## 2. Error Tracking & Context

### 2.1 No centralized FastAPI exception handler or error-tracking integration — **FIXED**
- **Severity:** `HIGH`
- **Status:** `FIXED` (`app/api/main.py` now registers `unhandled_exception_handler` logging `request_id` and returning `{"detail": "Internal server error", "request_id": ...}` with status 500.)
- **Gap:** `create_app()` defines no `@app.exception_handler(Exception)` and no error-tracking SDK (e.g., Sentry). Unhandled backend exceptions rely on Starlette's default 500 handler without attaching `request_id`, route parameters, or structured stack traces to application logs.
- **Exact Location:**
  - `app/api/main.py:12-56`
- **Fix Direction:** Register a global exception handler in `create_app()` that logs `logger.exception(...)` with `request_id`, method, and path, and returns a consistent JSON error envelope (without leaking internal tracebacks to the client).

### 2.2 Silent exception swallowing in LLM health check and JSON extraction — **FIXED**
- **Severity:** `HIGH`
- **Status:** `FIXED` (`app/llm/client.py` now logs warnings on healthcheck errors/non-200s/invalid JSON and debug logs on JSON extraction failures.)
- **Gap:**
  - `check_llm_health()` wraps the entire `/models` HTTP request and JSON parsing in `with contextlib.suppress(Exception):`, silently returning `(False, None)` without logging connection errors, timeouts, TLS failures, or non-200 status codes.
  - `extract_json_payload()` catches `Exception` on both `json.loads` attempts and returns `{}` with zero logging of the malformed payload length or parse error.
- **Exact Location:**
  - `app/llm/client.py:26-35`
  - `app/llm/client.py:47-55`
- **Fix Direction:** Log `logger.warning` / `logger.debug` with `exc_info` (or error type + status code) on healthcheck failures and JSON parse failures (truncating raw output to a safe preview without secrets).

### 2.3 Silent exception swallowing in ATS providers (`gupy` and `inhire`) — **FIXED**
- **Severity:** `MEDIUM`
- **Status:** `FIXED` (`app/providers/gupy/fetcher.py` and `app/providers/inhire/fetcher.py` narrow date catches to `(ValueError, TypeError)` with `logger.debug` and log tenant failures with `logger.warning`.)
- **Gap:** Several helper and tenant-query functions catch `Exception` and return fallback values without any logging:
  - `_buscar_vagas_tenant()` catches `Exception` and returns `[]`, masking HTTP timeouts, 429 rate limits, or schema changes on individual InHire tenants.
  - Date parsing helpers in `gupy/fetcher.py` and `inhire/fetcher.py` silently swallow `Exception`.
- **Exact Location:**
  - `app/providers/inhire/fetcher.py:50-51`
  - `app/providers/inhire/fetcher.py:63-64`
  - `app/providers/inhire/fetcher.py:177-178`
  - `app/providers/gupy/fetcher.py:35-36`
  - `app/providers/gupy/fetcher.py:48-49`
- **Fix Direction:** Narrow date-parsing catches to `(ValueError, TypeError)` with `logger.debug`, and log `logger.warning` in `_buscar_vagas_tenant()` with the tenant slug and error type.

### 2.4 Missing React `ErrorBoundary` and global frontend error reporting — **FIXED**
- **Severity:** `HIGH`
- **Status:** `FIXED` (`web/src/components/ErrorBoundary.tsx` wraps `<App />` in `web/src/main.tsx`, and `QueryCache.onError` surfaces background query failures via `toastSignal`.)
- **Gap:** Neither `main.tsx` nor `App.tsx` wraps the component tree in a React `ErrorBoundary`. An unhandled render error crashes the entire UI to a blank page with no fallback UI and no error capture. `QueryClient` has no global `QueryCache`/`MutationCache` `onError` hook, and no frontend error-tracking client (e.g., Sentry) is configured.
- **Exact Location:**
  - `web/src/main.tsx:7-21`
  - `web/src/App.tsx:85-122`
- **Fix Direction:** Add a top-level React `ErrorBoundary` with a recovery action ("Reload / Reset tab") and `console.error` / telemetry hook, plus a global `QueryCache` error handler for unexpected query failures.

### 2.5 Silent `catch` and SSE `onerror` handling in frontend hooks — **FIXED**
- **Severity:** `MEDIUM`
- **Status:** `FIXED` (`web/src/features/scraper/hooks/useRunStream.ts` warns on malformed SSE payloads and surfaces unexpected stream disconnects; `web/src/api/client.ts` falls back to `resp.text()`.)
- **Gap:**
  - `useRunStream` ignores JSON parse errors in `eventSource.onmessage` and closes `EventSource` silently in `eventSource.onerror` without surfacing a toast or connection-lost indicator to the user.
  - `apiFetch` silently ignores non-JSON error response bodies (`resp.text()` is never read as fallback).
  - `handleMarkReady` catches `patchMutation.mutateAsync` errors and returns early (relying solely on mutation `onError` toast, with no local error state).
- **Exact Location:**
  - `web/src/features/scraper/hooks/useRunStream.ts:35-41`
  - `web/src/api/client.ts:35-37`
  - `web/src/features/review/hooks/useReviewStudio.ts:170-172`
- **Fix Direction:** In `useRunStream`, surface an error toast or status banner when `onerror` fires unexpectedly before `done`. In `apiFetch`, fall back to `resp.text()` slice when `resp.json()` fails.

### 2.6 Dropped SSE log lines on `queue.Full` and `rejudge` log non-persistence — **FIXED (partial)**
- **Severity:** `MEDIUM`
- **Status:** `FIXED` (`app/api/run_manager.py` tracks `dropped_count` and logs warnings on drops; `app/pipeline.py` stores redacted `traceback.format_exc()` in `ScrapeRunRow.error_log`. Note: `rejudge` still does not persist a `ScrapeRunRow`.)
- **Gap:**
  - `_QueueLogHandler.emit()` uses `with contextlib.suppress(queue.Full):`, silently dropping log lines if a queue fills. (Currently `queue.Queue()` is unbounded by default, so `queue.Full` won't trigger unless `maxsize` is set, but suppressing without a counter hides backpressure.)
  - `run_pipeline()` catches `Exception` and stores only `str(erro)` in `ScrapeRunRow.error_log` (no traceback).
  - `api_trigger_rejudge()` invokes `run_manager.start_run(..., db_path=None)`, so `BackgroundRunManager._finalize_run()` skips persisting logs (`state.kind == "scrape"` and `db_path is not None`), leaving `rejudge` runs with no durable audit trail after process restart.
- **Exact Location:**
  - `app/api/run_manager.py:23-25`
  - `app/api/run_manager.py:108-112`
  - `app/api/routers/runs.py:78-81`
  - `app/pipeline.py:281-284`
- **Fix Direction:** Store `traceback.format_exc()` (or structured error summary + stack trace) in `ScrapeRunRow.error_log`, and persist `rejudge` run records/logs to SQLite.

---

## 3. AI & Pipeline Telemetry

### 3.1 LLM client discards token usage, latency, and model metadata — **FIXED**
- **Severity:** `HIGH`
- **Status:** `FIXED` (`app/llm/client.py:post_chat_completion` measures `duration_ms`, extracts `prompt_tokens`/`completion_tokens`/`total_tokens`, and logs structured `llm_call` telemetry on success and error.)
- **Gap:** `post_chat_completion()` extracts only `data["choices"][0]["message"]["content"]` and discards `data.get("usage")` (`prompt_tokens`, `completion_tokens`, `total_tokens`), does not measure request latency (`duration_ms`), and emits zero logs on success or failure. All three interactive LLM features (`generate_tailored_diff`, `parse_resume_with_llm`, `generate_outreach_dm`) call `post_chat_completion()` and therefore have zero server-side telemetry for latency, token cost, model used, or failure reason.
- **Exact Location:**
  - `app/llm/client.py:58-75`
  - `app/tailor/service.py:203-222`
  - `app/tailor/parser.py:135-147`
  - `app/outreach/service.py:104-123`
- **Fix Direction:** Measure `time.perf_counter()` in `post_chat_completion()`, extract `usage` and `model` from the response JSON, and emit a structured `logger.info` (e.g., `event=llm_call model=... duration_ms=... prompt_tokens=... completion_tokens=... status=ok`) and `logger.warning`/`error` on HTTP/timeout/parse failures.

### 3.2 `llm_matcher` bypasses `post_chat_completion()` and hides non-200 / invalid JSON failures — **FIXED**
- **Severity:** `HIGH`
- **Status:** `FIXED` (`app/matchers/llm_matcher.py` now calls `post_chat_completion()` and explicitly logs invalid/empty JSON responses before returning `PENDING`.)
- **Gap:** `avaliar_vaga_com_llm()` calls `requests.post(...)` directly instead of `post_chat_completion()`. When `resposta.status_code != 200` or `extract_json_payload(conteudo)` returns `{}`, it silently falls through to returning `LlmEvaluation(..., status="PENDING")` without logging the HTTP status code, response body, or parse failure—only `except Exception` at line 146 logs a warning. Latency and token usage per job are also not logged.
- **Exact Location:**
  - `app/matchers/llm_matcher.py:112-157`
- **Fix Direction:** Route `avaliar_vaga_com_llm()` through `post_chat_completion()` (or share the instrumented helper) and explicitly log non-200 status codes and empty/invalid JSON responses before falling back to `PENDING`.

### 3.3 Disconnected `run_id` vs `ScrapeRunRow.id` and missing CLI/stage traceability — **FIXED (partial)**
- **Severity:** `HIGH`
- **Status:** `FIXED` (`app/pipeline.py` now binds `run_id` for both API and CLI runs and logs `duration_ms` per stage via `timed_stage`; `app/api/run_manager.py` binds `run_id` in `_execute`.)
- **Gap:**
  - `BackgroundRunManager.start_run()` generates a 12-char hex string (`uuid.uuid4().hex[:12]`), while `run_pipeline()` creates an auto-increment integer `ScrapeRunRow.id`. The two IDs are never linked in the database or API response, making it impossible to correlate an SSE `run_id` directly with its persisted `scrape_runs` row.
  - `BackgroundRunManager._finalize_run()` calls `save_latest_scrape_run_logs(db_path, logs_snapshot)` which updates the *latest* row rather than targeting a specific `ScrapeRunRow.id`.
  - CLI invocations (`python -m app.main run` / `rejudge`) do not attach a log buffer to persist `ScrapeRunRow.logs_text`.
  - `run_pipeline()` does not record per-stage durations (`proxy_init`, `provider_fetch`, `sqlite_upsert`, `layer1_filter`, `llm_judge`, `pdf_export`).
- **Exact Location:**
  - `app/api/run_manager.py:65`
  - `app/api/run_manager.py:108-110`
  - `app/pipeline.py:254-289`
  - `app/main.py:43-51`
- **Fix Direction:** Generate/pass a single correlation `run_id` (or return `ScrapeRunRow.id` / store `external_run_id` on `ScrapeRunRow`), bind logs by `scrape_run_id` rather than "latest", attach a log handler for CLI runs too, and log `stage` + `duration_ms` at each pipeline phase boundary.

---

## 4. PII & Secret Hygiene

### 4.1 Verified clean in current logs, but lacks redaction guardrails — **FIXED**
- **Severity:** `LOW`
- **Status:** `FIXED` (`app/core/logging.py` adds `SensitiveDataFilter` + `redact_sensitive_text()` scrubbing Bearer tokens, `api_key`, `sk-*` keys, emails, and phones from all logs and tracebacks.)
- **Gap:** Static search across `app/` found **no** log statements printing `llm_api_key`, `Authorization: Bearer ...` headers, `email`, `phone`, or `full_name`. However:
  1. `MasterProfile.to_llm_summary_text()` includes `self.identity.full_name` and `self.identity.location` in LLM prompts, and `parse_resume_with_llm()` sends up to 9,000 characters of raw resume text (containing contact PII) to `settings.llm_base_url`.
  2. Exception strings (`str(exc)`) from `requests` calls are interpolated into `logger.warning` and HTTP error responses (`TailorGenerationError.llm_failed`, `ResumeParseError.llm_failed`, `OutreachGenerationError.llm_unavailable`), which could expose sensitive URL query parameters or response snippets if an upstream error includes them.
- **Exact Location:**
  - `app/models/profile.py:93-94`
  - `app/tailor/parser.py:130`
  - `app/tailor/service.py:20-21`
  - `app/tailor/parser.py:19-20`
  - `app/outreach/service.py:32-34`
  - `app/matchers/llm_matcher.py:146-147`
- **Fix Direction:** Keep LLM prompts/responses out of `INFO` logs, add a `logging.Filter` that redacts `Bearer <token>` / `api_key` patterns from all log messages and tracebacks, and log `type(exc).__name__` + sanitized message rather than raw exception strings in HTTP error responses.
