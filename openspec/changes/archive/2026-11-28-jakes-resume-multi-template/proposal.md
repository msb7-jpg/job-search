# Proposal

## Why

The resume tailoring pipeline previously hardcoded a single emerald sans-serif template (`resume.html.j2`) and a fixed `A4` page size. Adopting **Jake's Resume** (monochrome LaTeX-inspired serif layout) as the primary ATS default while introducing a registry-backed multi-template architecture lets candidates switch resume layouts instantly without re-running the LLM and configure default template and page size (`A4` vs `US Letter`) in Settings.

## What Changes

- Introduce a typed multi-template registry (`app/tailor/template_registry.py`) registering **Jake's Resume** (`jakes`, default) and **Modern Emerald** (`modern`, secondary).
- Add `app/tailor/templates/jakes.html.j2` (using locally installed Latin Modern Roman fonts, centered header with clickable contact links, small-caps section headers, 2-row subheadings, and `Summary` → `Experience` → `Academic Experience` → `Education` → `Technical Skills` → `Languages` ordering) and migrate `resume.html.j2` to `modern.html.j2` (deleting `resume.html.j2`).
- Persist `default_resume_template` and `resume_page_size` (`a4` | `letter`) in `UserSearchConfig` (`app/data/search_config.json`) and `template_id` on `TailoredResumeRow` (`app/db.py`).
- Add `GET /api/tailor/templates` and extend `POST/PATCH /api/jobs/{job_id}/tailor`, `GET /api/jobs/{job_id}`, and `PUT /api/config` with template validation and persistence.
- Expose a live **Resume template** selector in Review Studio's `PdfPreviewPane` (re-rendering via `PATCH` without re-calling the LLM) and a **Resume PDF Defaults** card in Settings (`ResumeDefaultsCard`).

## Capabilities

### New Capabilities
- `resume-templates`: Multi-template registry (`jakes` default, `modern` secondary), configurable `A4`/`letter` PDF page sizing, template discovery/switching APIs, Review Studio live template switcher, and Settings PDF defaults.

### Modified Capabilities
<!-- No existing main specs in openspec/specs/. -->

## Impact

- Backend: `app/tailor/template_registry.py`, `app/tailor/templates/{jakes,modern}.html.j2`, `app/tailor/renderer.py`, `app/core/user_config.py`, `app/db.py`, `app/api/{main,schemas}.py`, `app/api/routers/{tailor,config,jobs}.py`.
- Frontend: `web/src/api/{openapi.d.ts,queries.ts,mutations.ts}`, `web/src/types.ts`, `web/src/lib/constants.ts`, `web/src/features/review/`, `web/src/features/settings/`.
- Docs & Tests: `docs/{ARCHITECTURE,BUSINESS_RULES,FLOWS}.md`, `docs/plans/jakes-resume-multi-template.md`, `tests/test_tailor_templates.py`, `web/e2e/review-studio-tailor.spec.ts`.
