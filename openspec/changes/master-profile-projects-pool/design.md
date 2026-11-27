# Design

## Context
See `proposal.md` — Why. `MasterProfile` currently holds `experiences` and `academic_experiences` (`ExperienceEntry`), plus `education`, `skill_groups`, `languages`, and `qa_vault`. `ProfileStudioPage.tsx` currently renders `IdentitySummaryCard`, `QaVaultCard`, and `ExperiencePoolCard` (which only edits existing bullet text without adding/removing bullets or tags). `tailor-studio-v2` establishes `selected_bullet_ids` and `bullet_rewrites` on `TailoredDiff`.

## Goals / Non-Goals
- **Goals**:
  - Model `projects: list[ProjectEntry]` as a first-class career pool in `MasterProfile` with stable `proj_*` bullet IDs.
  - Let `generate_tailored_diff()` select relevant project bullets on demand (prioritizing `pinned` projects) without cluttering resumes for unrelated roles.
  - Provide complete CRUD in `ProfileStudioPage` for Projects, Academic Experiences & Monitorias, Skill Groups, and bullets/tags while keeping `ProfileStudioPage.tsx <= 120` lines and every card component `<= 200` lines.
- **Non-Goals**:
  - Automatic GitHub repository scraping/syncing (users enter or parse projects into `MasterProfile` manually or via resume upload).
  - Changing the 2-page PDF budget or ATS scoring weights defined in `tailor-studio-v2`.

## Decisions
1. **Dedicated `ProjectEntry` model (`app/tailor/models.py`)**:
   - Fields: `id: str`, `name: str`, `role: str = ""`, `url: str = ""`, `start_date: str = ""`, `end_date: str = ""`, `tech_stack: list[str] = []`, `pinned: bool = False`, `bullets: list[ExperienceBullet] = []`.
   - Alternative considered: overloading `academic_experiences` or `experiences` with a `kind` flag. Dedicated `projects` keeps the HTML resume section (`Selected Projects` / `Projetos`) distinct from work history and university monitorias, and allows `url`, `tech_stack`, and `pinned` semantics cleanly.
   - `MasterProfile.all_experience_bullets()` (or unified `all_bullets()` used by `verify_tailored_diff()` and `scoring.py`) includes `experiences`, `academic_experiences`, and `projects` so `proj_*` IDs work identically with `selected_bullet_ids`, `bullet_rewrites`, `JdRubric.responsibilities`, and anti-hallucination checks.
   - `MasterProfile.to_llm_summary_text()` includes project summaries (capped to keep judge prompts concise) so job evaluation (`llm_matcher.py`) also benefits from the candidate's broader project pool.
2. **On-Demand Selection & Conditional Rendering (`service.py`, `renderer.py`, `resume.html.j2`)**:
   - `generate_tailored_diff()` receives `projects_catalog` (`id`, `name`, `role`, `url`, `tech_stack`, `pinned`, `bullets`) alongside work and academic catalogs.
   - Prompt rules: include `pinned: true` projects whenever space allows within 2 pages; select non-pinned pool projects **only** when their `tech_stack` or domain evidence fills a concrete gap in the target JD.
   - `app/tailor/renderer.py` filters `profile.projects` against `selected_bullet_ids` and `bullet_rewrites`; `resume.html.j2` renders the `Projetos` / `Selected Projects` block **only** when `projects` is non-empty.
3. **Modular `ProfileStudioPage` Architecture (`web/src/features/profile/`)**:
   - Keep `ProfileStudioPage.tsx <= 120` lines as a thin orchestrator managing `draftOverride` and save/parse actions.
   - Extract modular cards (`<= 200` lines each):
     - `ProjectPoolCard.tsx`: add/remove projects, toggle `pinned`, edit `name`, `role`, `url`, `tech_stack`, and manage bullets/tags.
     - `AcademicPoolCard.tsx`: manage `academic_experiences` (monitorias, labs, coursework) with bullet/tag CRUD.
     - `SkillGroupsCard.tsx`: add/remove categories and skills.
     - Enhance `ExperiencePoolCard.tsx`: support adding/removing bullets and editing `tags` per bullet.
4. **Sequencing Dependency**:
   - Implement **after** `tailor-studio-v2` finishes (`selected_bullet_ids` + `bullet_rewrites` + `JdRubric` must already be in place).

## Risks / Trade-offs
- **Prompt length & 2-page PDF overflow** -> Cap catalog serialization cleanly and instruct the LLM to treat non-pinned projects as an on-demand pool strictly bounded by the 2-page budget; `renderer.py` overflow check remains active.
- **UI component line-count limits** -> Split project/academic/skill editors into separate card components (`<= 200` lines) with shared bullet-list subcomponent if needed.

## Verification
- Backend unit tests for `ProjectEntry` validation, `parse_resume_with_llm()` project extraction & deterministic `proj_*` IDs, on-demand project selection in `generate_tailored_diff()`, conditional `resume.html.j2` rendering, and `scoring.py` inclusion of selected project text.
- Regenerate OpenAPI types (`make gen-api-types`) and run `make check` (`0` exit code).
