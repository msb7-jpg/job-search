# Tasks

## 1. Multi-Template Registry & Templates

- [x] 1.1 Create `app/tailor/template_registry.py` registering `jakes` (default) and `modern`, plus `a4`/`letter` page size resolution, and verify registry unit tests pass (`tests/test_tailor_templates.py`).
- [x] 1.2 Add `app/tailor/templates/jakes.html.j2` (monochrome Latin Modern Roman layout) and `app/tailor/templates/modern.html.j2`, remove legacy `resume.html.j2`, update `app/tailor/renderer.py`, and verify HTML/PDF rendering tests pass.

## 2. Config, Persistence & API Contracts

- [x] 2.1 Add `default_resume_template` and `resume_page_size` to `UserSearchConfig` (`app/core/user_config.py`) and validate in `PUT /api/config`, verified by API config tests.
- [x] 2.2 Add `template_id` column and idempotent migration to `TailoredResumeRow` (`app/db.py`), expose `GET /api/tailor/templates`, and persist/return `template_id` in `POST/PATCH /api/jobs/{job_id}/tailor` and `GET /api/jobs/{job_id}`, verified by API tailor tests.

## 3. Frontend UI & Canonical Docs

- [x] 3.1 Regenerate `web/src/api/openapi.d.ts` (`make gen-api-types`), add `tailorQueries.templates()`, and wire the live template selector in Review Studio (`PdfPreviewPane`, `useReviewStudio`, `ReviewStudioModal`), verified by Playwright E2E (`web/e2e/review-studio-tailor.spec.ts`).
- [x] 3.2 Add `ResumeDefaultsCard` to `SettingsPage.tsx` for default resume template and PDF page size (`A4` / `US Letter`), and update `docs/{ARCHITECTURE,BUSINESS_RULES,FLOWS}.md` and `docs/plans/jakes-resume-multi-template.md`.

## 4. Full Verification

- [x] 4.1 Run `make check` (exit `0`) and `bunx --cwd web playwright test e2e/review-studio-tailor.spec.ts` (1 passed).
