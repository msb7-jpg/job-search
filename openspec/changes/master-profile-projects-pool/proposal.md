# Proposal

## Why
Today `MasterProfile` only captures what fits on a static resume (`experiences`, `academic_experiences`), leaving out personal, open-source, or portfolio projects that are only relevant to specific job postings, and `ProfileStudioPage` lacks editors for projects, academic experiences/monitorias, skill groups, and bullet/tag management. Turning `MasterProfile` into a complete career pool lets the tailoring engine pull relevant projects into the resume on demand without cluttering every application.

## What Changes
- Add `projects: list[ProjectEntry]` (`id`, `name`, `role`, `url`, `start_date`, `end_date`, `tech_stack`, `pinned`, `bullets` with stable `proj_*` IDs) to `MasterProfile` and `parse_resume_with_llm()`.
- Feed the full projects pool into `generate_tailored_diff()` so the LLM prioritizes `pinned` projects and selects relevant non-pinned `proj_*` bullets on demand when they close a stack or domain gap for the target job description within the 2-page PDF budget.
- Render a conditional `Projetos` / `Selected Projects` section in `app/tailor/templates/resume.html.j2` only when at least one project bullet is selected in `selected_bullet_ids`.
- Expand `ProfileStudioPage` (`web/src/features/profile/`) with modular editor cards (`<= 200` lines each, page orchestrator `<= 120` lines) for Projects Pool, Academic Experiences & Monitorias, Skill Groups, and full add/remove bullet and tag controls.

## Capabilities

### Modified Capabilities
- `cv-tailoring`: Store and parse personal/portfolio `projects` with stable `proj_*` IDs in `MasterProfile`, select relevant projects on demand during tailoring, and render the `Selected Projects` section conditionally in `resume.html.j2`.
- `dashboard-ui`: Expand `ProfileStudioPage` with dedicated editor cards for Projects Pool (including `pinned` flag, URL, and `tech_stack`), Academic Experiences & Monitorias, Skill Groups, and full bullet/tag CRUD.

## Impact
- Backend: `app/tailor/models.py`, `app/tailor/parser.py`, `app/tailor/service.py`, `app/tailor/renderer.py`, `app/tailor/scoring.py`, `app/tailor/templates/resume.html.j2`.
- Frontend: `web/src/api/openapi.d.ts`, `web/src/features/profile/` (`ProfileStudioPage.tsx`, `ExperiencePoolCard.tsx`, new `ProjectPoolCard.tsx`, `AcademicPoolCard.tsx`, `SkillGroupsCard.tsx`).
- Sequencing: Builds on `tailor-studio-v2` (`selected_bullet_ids` and `bullet_rewrites`).
