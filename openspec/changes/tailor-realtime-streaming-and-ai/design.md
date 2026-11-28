# Design

## Context

See `proposal.md` for motivation. Currently:
- `ReviewStudioModal` runs a single `POST /api/jobs/{job_id}/tailor` mutation while a frontend timer simulates step transitions in `TailoringProgressView`.
- `ProfileStudioPage` / `ResumeImporterCard` runs `POST /api/profile/parse` with only a disabled `Parsing...` button.
- `TailoredDiffEditor` renders `BeforeAfterDiffCard` for `tailored_summary` and bullets, but uses a plain `<Input>` for `headline`.
- `app/tailor/scoring.py` uses `JdRubric` when present, but `Skills Alignment` and `Formatting & Readability` often fall back to rigid heuristics, and `AtsScoreSidebar` renders a standalone `"Honest Missing Keywords (not faked)"` card.

## Goals / Non-Goals

**Goals:**
- Replace simulated frontend loading with real SSE streams (`fetch` + `ReadableStream` SSE parser on the client since `POST` bodies/files are sent) driven by backend execution stages.
- Upgrade `JdRubric` / LLM tailoring prompt so the AI produces structured semantic evidence and text-readability assessments for `Skills Alignment`, `Experience Relevance`, `Qualifications Match`, and `Formatting & Readability`, while Python deterministically computes all section scores/`delta` values, `Keyword Match`, layout limits, and anti-hallucination checks.
- Add `BeforeAfterDiffCard` for `Headline` and fold missing keywords into section cards.

**Non-Goals:**
- Adding new third-party streaming libraries (we can use native `StreamingResponse` in FastAPI and native `fetch` `ReadableStream` SSE parsing in TypeScript, respecting `GEMINI.md`'s no-new-dependencies rule).

## Decisions

- **POST SSE via `StreamingResponse` + `fetch` reader**: Because `tailor` sends JSON options and `parse` sends `multipart/form-data` (PDF upload), standard `EventSource` (GET-only) does not fit. Using `StreamingResponse(media_type="text/event-stream")` on `POST .../stream` and a small reusable `readSseStream()` helper in `web/src/api/` keeps both existing non-streaming endpoints intact (or delegates to the same service with an optional `on_progress` callback) and streams real backend stages (`reading_profile`, `analyzing_jd`, `matching_sections`, `rewriting_diff`, `rendering_pdf` for tailor; `extracting_text`, `structuring_profile`, `validating_result` for parse).
- **Hybrid AI mapping + deterministic scoring for non-keyword sections**: Keep numeric `score` (`0–100`) and `delta` computation deterministic in Python (`app/tailor/scoring.py`) instead of asking the LLM for raw numbers. Extend `JdRubric` with semantic `skill_alignments` (`SkillAlignmentItem`: `skill`, `matched_by`, `met` across skill groups and bullets so synonyms/varied phrasings match), optional `reason`/`evidence` on `JdResponsibility` and `JdQualification` (continuing to verify `evidence_bullet_ids` against `valid_ids`), and `readability_checks` (concise text-clarity/action-verb checks from the LLM) which `compute_ats_breakdown()` combines with post-render deterministic checks (`page_count <= MAX_RESUME_PAGES`, `0` hallucination warnings from `verify_tailored_diff()`, summary length, contact completeness). `Keyword Match` remains 100% deterministic (`term_in_text`).
- **Headline diff**: Pass `originalHeadline={profile.identity.headline}` into `TailoredDiffEditor` and render `BeforeAfterDiffCard` above the `Headline` input whenever `tailored_headline` differs from `originalHeadline`.
- **Dilute Honest Missing Keywords**: Remove the standalone amber `"Honest Missing Keywords (not faked)"` card at the bottom of `AtsScoreSidebar`; merge `missing_keywords_honest_note` into the `Skills Alignment` / `Keyword Match` section's `missing_items` with a subtle helper caption inside the expanded drawer.

## Risks / Trade-offs

- **LLM latency with richer rubric**: Asking the LLM to also score formatting/readability and skills alignment in the same structured JSON response avoids an extra round-trip; keeping `max_tokens` sufficient and `temperature=0.1` avoids extra latency.
- **SSE buffering in proxies/dev server**: Return `Cache-Control: no-cache` and `X-Accel-Buffering: no` headers on `StreamingResponse` so Vite proxy and browsers flush events immediately.
