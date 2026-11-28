# Tasks

## 1. Backend AI Section Evaluation & Progress Callbacks

- [x] 1.1 Extend `JdRubric` in `app/tailor/models.py` and the LLM prompt in `app/tailor/service.py` with semantic `skill_alignments` (`SkillAlignmentItem`: `skill`, `matched_by`, `met`), enriched `JdResponsibility` / `JdQualification` evidence notes, and text `readability_checks` (without raw LLM numeric scores)
- [x] 1.2 Update `compute_ats_breakdown()` in `app/tailor/scoring.py` to deterministically compute `score` and `delta` from semantic `skill_alignments`, verified `JdResponsibility` bullet IDs, `JdQualification` items, and hybrid `Formatting & Readability` (deterministic `page_count`/anti-hallucination/contact checks + LLM text-readability checks) alongside deterministic `Keyword Match`, and verify unit tests pass in `pytest`
- [x] 1.3 Add optional `on_progress` stage callbacks to `generate_tailored_diff()` (`app/tailor/service.py`) and `parse_resume_with_llm()` (`app/tailor/parser.py`) emitting ordered stage/insight events

## 2. Backend SSE Streaming Endpoints

- [x] 2.1 Add `POST /api/jobs/{job_id}/tailor/stream` in `app/api/routers/tailor.py` and `POST /api/profile/parse/stream` in `app/api/routers/profile.py` returning `StreamingResponse` (`text/event-stream`, `Cache-Control: no-cache`) with `stage`, `complete`, and `error` events
- [x] 2.2 Add FastAPI TestClient SSE tests verifying stage emission order, final payload, and fail-closed error events pass `pytest`

## 3. Frontend Real-Time SSE, Headline Diff & Sidebar Polish

- [x] 3.1 Implement a shared `readSseStream()` helper in `web/src/api/` and wire `useTailorStream` (for `ReviewStudioModal` / `TailoringProgressView`) and `useParseResumeStream` (for `ProfileStudioPage` / `ResumeImporterCard`) to replace simulated frontend timers/spinners with backend SSE stages
- [x] 3.2 Pass `originalHeadline` into `TailoredDiffEditor.tsx` and render `BeforeAfterDiffCard` above the `Headline` input when `tailored_headline` differs from the original
- [x] 3.3 Remove the standalone `"Honest Missing Keywords (not faked)"` box from `AtsScoreSidebar.tsx` and integrate missing keywords into the `Keyword Match` / `Skills Alignment` expandable section card
- [ ] 3.4 Run `make gen-api-types` and `make check` and verify exit code `0`
