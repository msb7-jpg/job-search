# Tasks

## 1. Design & Schema Decisions

- [x] 1.1 Resolve open design questions (ATS scoring fields, `MasterProfile` academic/monitoria schema, progress streaming).

## 2. Backend Academic Support & 2-Page Guardrail

- [x] 2.1 Update `app/tailor/models.py`, `app/tailor/parser.py`, and `resume.html.j2` to support academic experiences and monitorias.
- [x] 2.2 Update `app/tailor/renderer.py` page-count guardrail from 1 page to 2 pages and constrain LLM prompt to rewrite only what is needed.

## 3. Initial Review Studio Modal

- [x] 3.1 Convert `ReviewStudioModal.tsx` to a translucent dialog with live step states, before/after diff highlighting, ATS/section score cards, and on-demand JD popup.

## 4. Initial Verification

- [x] 4.1 Add tests and run `make check`.

## 5. Hybrid ATS Scoring & Unicode Normalization

- [x] 5.1 Add `JdRubric`, `JdResponsibility`, `JdQualification`, and `BulletRewrite` models in `app/tailor/models.py` and replace `bullet_overrides` with `selected_bullet_ids` and `bullet_rewrites`; verify with pytest unit tests covering model validation and round-trip serialization.
- [x] 5.2 Refactor `app/tailor/scoring.py` to compute all 5 ATS sections deterministically from `TailoredDiff.jd_rubric` with Unicode `NFKD` normalization and PT/EN stopword filtering; verify with pytest tests covering Portuguese accented terms (`técnico`, `código`, `integração`), apples-to-apples Original vs Tailored deltas, and `PATCH` recalculation without calling the LLM.

## 6. Minimal-Diff Tailoring & Deduplication Guardrails

- [x] 6.1 Update `app/tailor/service.py` prompt and post-processing to output `selected_bullet_ids`, `bullet_rewrites` (with `reason` and `target_term`), and `jd_rubric`, enforcing holistic resume-wide deduplication and no fact amputation; strip no-op rewrites and add `redundant_rewrite` detection in `verify_tailored_diff()`; verify with pytest unit tests.
- [x] 6.2 Update `app/tailor/renderer.py` and `app/api/routers/tailor.py` to render from `selected_bullet_ids` + `bullet_rewrites` and recompute `ats_breakdown` from persisted `jd_rubric` on `PATCH`; run `make gen-api-types` and verify `web/src/api/openapi.d.ts` and router tests pass.

## 7. Review Studio UI Alignment & Full Gate

- [x] 7.1 Update `web/src/features/review/` (`types.ts`, `TailoredDiffEditor.tsx`, `BeforeAfterDiffCard.tsx`, `AtsScoreSidebar.tsx`, and hooks) to consume `selected_bullet_ids`, `bullet_rewrites` (rendering `reason`/`target_term` justification and Reset-to-verbatim), and the 5 hybrid ATS sections; verify with `bun run tsc` and `bun run eslint`.
- [x] 7.2 Run full quality gate `make check` and confirm exit code `0` across all backend and frontend checks.
