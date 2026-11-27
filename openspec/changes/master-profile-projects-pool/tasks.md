# Tasks

## 1. Backend Projects Pool Schema & Parser

- [ ] 1.1 Add `ProjectEntry` to `MasterProfile.projects` in `app/tailor/models.py` (with `pinned`, `tech_stack`, `url`, and `proj_*` bullets included in `all_experience_bullets()` and `to_llm_summary_text()`); verify with pytest unit tests on validation and bullet indexing.
- [ ] 1.2 Update `parse_resume_with_llm()` in `app/tailor/parser.py` to extract projects with deterministic `proj_*` IDs and sanitize null values; verify with pytest parser unit tests.

## 2. On-Demand Tailoring, Conditional PDF & OpenAPI Sync

- [ ] 2.1 Update `generate_tailored_diff()` (`app/tailor/service.py`) and `app/tailor/scoring.py` to pass `projects_catalog`, prioritize `pinned` projects, select relevant pool projects on demand, and score selected project bullets; verify with pytest unit tests.
- [ ] 2.2 Update `app/tailor/renderer.py` and `app/tailor/templates/resume.html.j2` to render `Projetos` / `Selected Projects` conditionally only when `proj_*` bullets are selected, and run `make gen-api-types` to update `web/src/api/openapi.d.ts`; verify with pytest renderer tests and `bun run tsc`.

## 3. Profile Studio UI Editors & Full Gate

- [ ] 3.1 Build `ProjectPoolCard.tsx`, `AcademicPoolCard.tsx`, and `SkillGroupsCard.tsx`, enhance `ExperiencePoolCard.tsx` with bullet add/remove and tag editing (`<= 200` lines each), and wire them into `ProfileStudioPage.tsx` (`<= 120` lines); verify with `bun run tsc` and `bun run eslint`.
- [ ] 3.2 Run full quality gate `make check` and confirm exit code `0` across all backend and frontend checks.
