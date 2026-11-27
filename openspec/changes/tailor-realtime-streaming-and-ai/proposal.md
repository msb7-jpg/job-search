# Proposal

## Why

1. **Simulated loading**: Both Tailor Studio (`TailoringProgressView`) and Resume Parsing (`ResumeImporterCard`) currently fake progress in the frontend instead of streaming real backend execution stages.
2. **Missing Headline diff**: `TailoredDiffEditor` shows a word-by-word before/after diff for `Tailored Summary`, but `Headline` is a plain text input with no diff view even when rewritten substantially.
3. **Heuristic-only ATS sections & jarring missing-keywords box**: `Experience Relevance`, `Skills Alignment`, `Qualifications Match`, and `Formatting & Readability` in `app/tailor/scoring.py` rely heavily on deterministic keyword/rubric heuristics rather than AI-driven semantic evaluation, and `AtsScoreSidebar` renders a standalone `"Honest Missing Keywords (not faked)"` box that feels out of place and should be diluted into an existing section card.

## What Changes

- **Backend-driven SSE streaming**: Add SSE streaming endpoints for resume tailoring (`POST /api/jobs/{job_id}/tailor/stream` or SSE stream) and LLM resume parsing (`POST /api/profile/parse/stream` or equivalent) so the backend drives real-time progress stages, live insights, and completion/error payloads, replacing simulated frontend-only timers.
- **AI-powered Tailor sections (excluding Keyword Match)**: Enhance `app/tailor/` LLM tailoring and `scoring.py` so `Experience Relevance`, `Skills Alignment`, `Qualifications Match`, and `Formatting & Readability` are informed by AI evaluation alongside deterministic anti-hallucination verification.
- **Headline diff**: Add a before/after word-level diff view (`BeforeAfterDiffCard`) for `Headline` in `TailoredDiffEditor`, matching `Tailored Summary`.
- **Dilute Honest Missing Keywords**: Remove the standalone `"Honest Missing Keywords (not faked)"` callout card from `AtsScoreSidebar` and integrate missing-keyword guidance naturally into the `Keyword Match` / `Skills Alignment` section card.

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `cv-tailoring`: Add AI-driven section evaluation (Experience Relevance, Skills Alignment, Qualifications Match, Formatting & Readability) and backend stage progress emission for tailoring and resume parsing.
- `dashboard-api`: Expose SSE streaming endpoints for real-time tailoring and resume-parsing progress.
- `dashboard-ui`: Replace simulated frontend loading with backend-driven SSE progress in Tailor Studio and Profile Resume Parser, add `Headline` diff view, and fold missing keywords into section cards.

## Impact

- `app/tailor/service.py`, `app/tailor/scoring.py`, `app/tailor/parser.py`, `app/tailor/models.py`
- `app/api/routers/tailor.py`, `app/api/routers/profile.py`
- `web/src/features/review/` (`ReviewStudioModal.tsx`, `TailoringProgressView.tsx`, `TailoredDiffEditor.tsx`, `AtsScoreSidebar.tsx`, hooks)
- `web/src/features/profile/` (`ProfileStudioPage.tsx`, `ResumeImporterCard.tsx`, hooks)
- `tests/` (backend SSE + scoring/tailor tests)
