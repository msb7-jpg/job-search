# Profile Projects, Hidden Fields & Parser Fidelity

## Goal
Ensure all resume sections—especially **Projects** (a core section of `jake-resume.pdf`), **Academic Experiences**, **Education details**, **Experience locations**, and **Identity contact links**—are parsed accurately from PDF/Markdown/text resumes, preserved across re-parses, editable in the Profile UI, and rendered in tailored PDFs.

## Scope

### 1. Backend Domain & Tailoring (`app/models/profile.py`, `app/tailor/`)
- **`ProjectEntry` in `MasterProfile`:**
  - Add `ProjectEntry` (`id`, `name`, `role`, `tech_stack: list[str]`, `url`, `start_date`, `end_date`, `bullets: list[ExperienceBullet]`) and `projects: list[ProjectEntry]` (bounded `max_length=15`) to `MasterProfile` (`app/models/profile.py`), fulfilling `docs/BUSINESS_RULES.md`.
  - Include `self.projects` bullets in `MasterProfile.all_experience_bullets()`, `to_llm_summary_text()`, `collect_resume_text()` (`app/tailor/text_utils.py`), and `compute_ats_breakdown()` (`app/tailor/scoring.py`).
- **Tailoring & PDF Rendering:**
  - Include `projects` catalog in `generate_tailored_diff()` (`app/tailor/service.py`) so the LLM can select/verify project bullet IDs (`proj_<slug>_1`) and include `projects` in `has_profile_content`.
  - Add `_select_rendered_projects()` in `app/tailor/renderer.py` and render a **Projects** section (`labels.projects`: `"Projects"` / `"Projetos"`) in `app/tailor/templates/jakes.html.j2` and `modern.html.j2`.

### 2. Parser Fidelity & PDF Link Extraction (`app/tailor/parser.py`)
- **PDF `/Annots` link extraction:** Extend `extract_text_from_upload()` to extract `/URI` annotations from PDF pages (deduplicated, excluding `mailto:`/`tel:` duplicates if already in text) and append an `[Extracted Links]` block so LaTeX/Jake's Resume hyperlinks (GitHub, LinkedIn, live project URLs) are visible to the LLM.
- **Schema & Prompt:** Add `projects` to `parse_resume_with_llm()` JSON schema and rules (distinguishing personal/technical projects `proj_<slug>_1` from university teaching/research `academic_experiences` `acad_<org>_1`), and assign deterministic IDs via `_ensure_unique_project_ids()`.
- **Input/Output Limits:** Raise raw resume input slice from `9000` to `14000` chars and `max_tokens` from `3500` to `5000` so dense 2-page resumes are not truncated.

### 3. Profile Studio UI (`web/src/features/profile/`) & `qa_vault` Preservation
- **`IdentitySummaryCard.tsx`:** Expose `phone` and `portfolio_url` inputs alongside the existing 6 identity fields.
- **`ExperiencePoolCard.tsx`:** Expose `location` input on each experience entry; support custom `title`, `emptyLabel`, and `addLabel` props so it can render both **Experience Bullet Pool** and **Academic Experiences & Teaching**.
- **`ProjectsPoolCard.tsx`:** New component (`<= 200` lines) to add/edit/delete `ProjectEntry` items (`name`, `role`, `url`, `start_date`, `end_date`, `tech_stack`, and `bullets`).
- **`SkillsLanguagesCard.tsx`:** Expose `start_date`, `location`, and `highlights` (comma/newline or list editor) on `EducationEntry` items.
- **`useProfileStudio.ts`:** On `handleParse()`, preserve any non-empty `qa_vault` keys/values from the existing `draft` so re-parsing a resume never wipes screening answers.
- **`web/src/features/review/types.ts`:** Include `profile.projects` bullets in `buildOriginalBulletMap()`.

### 4. Verification & Docs
- Sync `web/src/api/openapi.d.ts` via `make gen-api-types`.
- Update `docs/FLOWS.md` and `web/e2e/profile-to-settings.spec.ts` + `tests/e2e/fake_llm_server.py`.
- Add unit tests for `ProjectEntry`, PDF `/Annots` link extraction, project rendering in templates, and `qa_vault` preservation.
- Run `make check` and Playwright E2E tests.
