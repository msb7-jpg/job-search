# Proposal

## Why
The current Review Studio (`ReviewStudioModal.tsx`) is a static fullscreen view that hides tailoring progress, doesn't clearly highlight what changed from the base resume, keeps the full job description permanently occupying space, enforces a 1-page PDF limit instead of 2 pages, and ignores academic experiences/monitorias during resume parsing and tailoring. In addition, the initial ATS scoring relied on ASCII-only regex over raw JD text (splitting accented Portuguese words into fragments and collapsing `Experience Relevance` into `Keyword Match`), while `bullet_overrides` conflated bullet selection with text rewriting—causing unnecessary synonym paraphrasing and stripping real technical facts.

## What Changes
- Replace the fullscreen Review Studio with a slightly translucent modal dialog (`ReviewStudioModal`) featuring live reactive step-by-step progress (Reading resume -> Analyzing job offer -> Matching -> Rewriting, inspired by `assets/tailor-cv-ui-example.png`).
- Add clear before/after diff highlighting so only modified bullets/summary stand out, and move the original Job Description into an on-demand popup/drawer instead of permanent split-pane space.
- Surface ATS match score overview and per-section score breakdowns across **5 semantically distinct sections** (`Keyword Match`, `Skills Alignment`, `Experience Relevance`, `Qualifications Match`, `Formatting & Readability`), powered by a **hybrid rubric** (the LLM extracts a structured `JdRubric` alongside the diff, and `app/tailor/scoring.py` computes deterministic scores with Unicode `NFKD` normalization and PT/EN stopword filtering, supporting instant deterministic recalculation on `PATCH` without extra LLM calls).
- **BREAKING** (`TailoredDiff` schema): Replace `bullet_overrides` with structural separation of verbatim selection (`selected_bullet_ids: list[str]`) and justified exception rewrites (`bullet_rewrites: dict[str, BulletRewrite]` with `text`, `reason`, and `target_term`), enforced by a **resume-wide deduplication rule** (do not rewrite a bullet for a JD term already covered in another selected bullet, `selected_skill_groups`, or `tailored_summary`) and a **no-fact-amputation rule** (never strip real technologies or metrics from original bullets).
- Raise the PDF page-count guardrail in `app/tailor/renderer.py` from 1 page to **2 pages**.
- Update `MasterProfile`, `app/tailor/parser.py`, and `resume.html.j2` to parse, store, and tailor academic experiences and monitorias (e.g., university coursework/degree & teaching assistantships).

## Capabilities

### Modified Capabilities
- `cv-tailoring`: Support 2-page PDF guardrail, academic experience/monitoria parsing and tailoring, hybrid 5-section ATS scoring with Unicode PT/EN normalization, and verbatim-by-default bullet selection (`selected_bullet_ids`) with justified, deduplicated rewrites (`bullet_rewrites`).
- `dashboard-ui`: Translucent modal Review Studio with reactive step progress, inline before/after diff highlighting with rewrite justification badges, on-demand JD popup, and 5 distinct ATS/section score cards.

## Impact
- Backend: `app/tailor/models.py`, `app/tailor/parser.py`, `app/tailor/scoring.py`, `app/tailor/service.py`, `app/tailor/renderer.py`, `app/tailor/templates/resume.html.j2`, `app/api/routers/tailor.py`.
- Frontend: `web/src/api/openapi.d.ts`, `web/src/features/review/` (`ReviewStudioModal.tsx`, `AtsScoreSidebar.tsx`, `BeforeAfterDiffCard.tsx`, `TailoredDiffEditor.tsx`, hooks, `types.ts`).
- References: `assets/tailor-cv-ui-example.png`, `assets/tailor-overview-and-options.png`, `assets/tailor-sections-score.png`.
