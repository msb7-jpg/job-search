# Tasks

## 1. Backend AI Section Evaluation & Progress Callbacks

- [ ] 1.1 Extend `JdRubric` / `TailoredDiff` in `app/tailor/models.py` and the LLM prompt in `app/tailor/service.py` so the AI evaluates `Experience Relevance`, `Skills Alignment`, `Qualifications Match`, and `Formatting & Readability` with structured scores, matched items, and gaps
- [ ] 1.2 Update `compute_ats_breakdown()` in `app/tailor/scoring.py` to consume AI-evaluated section assessments alongside deterministic `Keyword Match` and anti-hallucination verification, and verify unit tests pass in `pytest`
- [ ] 1.3 Add optional `on_progress` stage callbacks to `generate_tailored_diff()` (`app/tailor/service.py`) and `parse_resume_with_llm()` (`app/tailor/parser.py`) emitting ordered stage/insight events

## 2. Backend SSE Streaming Endpoints

- [ ] 2.1 Add `POST /api/jobs/{job_id}/tailor/stream` in `app/api/routers/tailor.py` and `POST /api/profile/parse/stream` in `app/api/routers/profile.py` returning `StreamingResponse` (`text/event-stream`, `Cache-Control: no-cache`) with `stage`, `complete`, and `error` events
- [ ] 2.2 Add FastAPI TestClient SSE tests verifying stage emission order, final payload, and fail-closed error events pass `pytest`

## 3. Frontend Real-Time SSE, Headline Diff & Sidebar Polish

- [ ] 3.1 Implement a shared `readSseStream()` helper in `web/src/api/` and wire `useTailorStream` (for `ReviewStudioModal` / `TailoringProgressView`) and `useParseResumeStream` (for `ProfileStudioPage` / `ResumeImporterCard`) to replace simulated frontend timers/spinners with backend SSE stages
- [ ] 3.2 Pass `originalHeadline` into `TailoredDiffEditor.tsx` and render `BeforeAfterDiffCard` above the `Headline` input when `tailored_headline` differs from the original
- [ ] 3.3 Remove the standalone `"Honest Missing Keywords (not faked)"` box from `AtsScoreSidebar.tsx` and integrate missing keywords into the `Keyword Match` / `Skills Alignment` expandable section card
- [ ] 3.4 Run `make gen-api-types` and `make check` and verify exit code `0`
