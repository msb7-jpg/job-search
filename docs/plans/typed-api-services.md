# Plan: OpenAPI-Typed Client & `services/` Layer (`docs/plans/typed-api-services.md`)

Refactor the frontend API layer so that:
1. All HTTP/SSE/URL contracts (paths, methods, path params, query params, request bodies, and response types) are derived directly from `paths` in [`web/src/api/openapi.d.ts`](file:///home/miguelsb/workspace/job-search/web/src/api/openapi.d.ts) with zero new dependencies.
2. `apiFetch` and raw `/api/...` endpoints are encapsulated inside `web/src/services/` modules, and TanStack queries, mutations, and feature hooks only call clean service functions.
3. ESLint boundaries mechanically prevent `apiFetch`, `readSseStream`, or raw `/api/...` calls from leaking into `api/`, `features/`, or `components/`.

---

## 1. Why `openapi.d.ts` `paths` Were Not Used

- `openapi-typescript` already generates `paths` and `operations` in [`web/src/api/openapi.d.ts`](file:///home/miguelsb/workspace/job-search/web/src/api/openapi.d.ts), but [`web/src/types.ts`](file:///home/miguelsb/workspace/job-search/web/src/types.ts) only reads `components['schemas']`.
- [`web/src/api/client.ts`](file:///home/miguelsb/workspace/job-search/web/src/api/client.ts) exposes `apiFetch<T>(url: string, init?: RequestInit)`, leaving `url`, `method`, `body`, query/path params, and return type `T` untyped at call sites.
- Several query/mutation/hook files also hand-wrote inline request/response types (`JobFilters`, `UpdateRecruiterVariables`, `GenerateOutreachDmResponse`, `{ run_id: string }`, `{ blacklisted_companies: string[]; ignored_jobs_count: number }`) instead of deriving them from `paths`.
- Because `GEMINI.md` forbids adding new dependencies (such as `openapi-fetch`) without approval, a lightweight, zero-dependency TypeScript wrapper over `paths` gives the same compile-time guarantees.

---

## 2. Target Architecture

### 2.1 OpenAPI-Typed Transport (`web/src/services/client.ts` & `web/src/services/sse.ts`)

- Move `apiFetch` and `ApiError` into `web/src/services/client.ts` (removing `web/src/api/client.ts`), and move `readSseStream` into `web/src/services/sse.ts` (removing `web/src/api/sse.ts`).
- Implement `apiFetch<Path extends keyof paths, Method extends HttpMethod<Path>>(...)` driven by `openapi.d.ts` `paths`:
  - **Path & Method:** constrained to valid `(path, method)` pairs in `paths`.
  - **Path Params:** required whenever `op['parameters']['path']` is defined; interpolated with `encodeURIComponent`.
  - **Query Params:** typed from `op['parameters']['query']`; defined non-empty values serialized via `URLSearchParams`.
  - **Request Body:** typed from `op['requestBody']['content']['application/json']` (automatically `JSON.stringify`'d) or `FormData` for `multipart/form-data`.
  - **Response Type:** inferred from `op['responses'][200]['content']['application/json']` (no manual `<T>` generic at call sites).
- Export `buildApiUrl<Path extends keyof paths>(path, params)` for non-JSON endpoints (`EventSource`, `<iframe src>` / PDF URLs, and `readSseStream`).
- Update `readSseStream` in `web/src/services/sse.ts` to accept a typed `Path extends keyof paths` (or URL built via `buildApiUrl`) so SSE endpoints are also schema-checked.

### 2.2 Domain Service Modules (`web/src/services/`)

Each service module wraps `apiFetch` / `readSseStream` / `buildApiUrl` and exports clean, TSDoc-documented domain functions:

| Service File | Functions | Endpoints Covered |
| --- | --- | --- |
| `jobsService.ts` | `listJobs`, `getJob`, `updateJobStatus`, `updateRecruiter`, `generateOutreachDm`, `patchTailor`, `streamTailorResume`, `getResumePdfUrl` | `/api/jobs`, `/api/jobs/{job_id}`, `/status`, `/recruiter`, `/outreach-dm`, `/tailor`, `/tailor/stream`, `/resume.pdf` |
| `runsService.ts` | `listRuns`, `getRunLogs`, `getRunDetails`, `triggerRun`, `rejudgeRun`, `deleteRun`, `openRunStream` | `/api/runs`, `/trigger`, `/rejudge`, `/runs/{run_id}`, `/details`, `/logs`, `/stream` |
| `configService.ts` | `getConfig`, `updateConfig`, `blacklistCompany`, `probeQuery`, `getQueryStats` | `/api/config`, `/blacklist`, `/probe-query`, `/query-stats` |
| `profileService.ts` | `getProfile`, `updateProfile`, `streamParseResume` | `/api/profile`, `/profile/parse/stream` |
| `tailorService.ts` | `listTemplates` | `/api/tailor/templates` |

### 2.3 Callers (`web/src/api/` & `web/src/features/`)

- **`web/src/api/queries.ts`**: replace all `apiFetch(...)` and `buildJobsQueryString` calls with `jobsService`, `runsService`, `configService`, `profileService`, `tailorService`. Derive `JobFilters` from `paths['/api/jobs']['get']['parameters']['query']`.
- **`web/src/api/mutations.ts`**: replace all `apiFetch(...)` calls with service calls; remove inline response/request types.
- **`web/src/api/outreach.ts` & `web/src/api/probe.ts`**: delegate to `jobsService` / `configService`; remove hand-written `GenerateOutreachDmResponse` / `UpdateRecruiterVariables`.
- **Feature hooks & components**:
  - `useScraperActions.ts`: replace direct `apiFetch` calls for `/api/runs/trigger` and `/api/runs/rejudge` with `runsService.triggerRun` / `runsService.rejudgeRun` (or mutations in `api/mutations.ts`).
  - `useRunStream.ts`: replace `new EventSource('/api/runs/...')` with `runsService.openRunStream(runId)`.
  - `useReviewStudio.ts`: replace `readSseStream('/api/jobs/...')` with `jobsService.streamTailorResume(...)`.
  - `useProfileStudio.ts`: replace `readSseStream('/api/profile/parse/stream')` with `profileService.streamParseResume(...)`.
  - `PdfPreviewPane.tsx`: replace `/api/jobs/${jobId}/resume.pdf?v=${pdfVersion}` with `jobsService.getResumePdfUrl(jobId, pdfVersion)`.

### 2.4 Mechanical Enforcement (`web/eslint.config.js`)

- Register `{ type: 'services', pattern: 'src/services/*' }` in `boundaries/elements`.
- Add `boundaries/dependencies` policies:
  - `services` cannot import `components`, `features`, `state`, or `api` (except `src/api/openapi.d.ts` type-only).
  - `api`, `features`, `components`, and `state` cannot import `src/services/client` or `src/services/sse` (enforced via `no-restricted-imports`), ensuring `apiFetch` and `readSseStream` are only usable inside `src/services/`.
- Include `src/services/**/*.ts` in `nonUiDocsConfig` for TSDoc/JSDoc enforcement.

---

## 3. Verification & Docs

1. Update [`docs/ARCHITECTURE.md`](file:///home/miguelsb/workspace/job-search/docs/ARCHITECTURE.md) and [`docs/PATTERNS.md`](file:///home/miguelsb/workspace/job-search/docs/PATTERNS.md) to reflect `web/src/services/`.
2. Run `make check` (`tsc`, `eslint`, `fallow`, `ruff`, `pyright`, `pytest`, etc.) and confirm exit code `0`.
