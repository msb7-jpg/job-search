# Feature Spec: Jake's Resume Default & Multi-Template Architecture

## Overview
Adopt **Jake's Resume** (`jakes`) as the default ATS PDF resume template while introducing a registry-backed multi-template rendering architecture that preserves the previous emerald template as `modern` and makes adding future templates a single-file + registry-entry operation.

## Requirements
1. **Multi-Template Registry (`app/tailor/template_registry.py`)**
   - `DEFAULT_RESUME_TEMPLATE_ID = "jakes"`
   - Registered templates:
     - `jakes` — **Jake's Resume** (`jakes.html.j2`, `is_default=True`): monochrome LaTeX-inspired layout using locally installed Latin Modern Roman serif typography, centered header with clickable contact links, small-caps section headers with full-width horizontal rules, and 2-row experience/education subheadings.
     - `modern` — **Modern Emerald** (`modern.html.j2`, `is_default=False`): sans-serif layout with emerald accents.
   - Section order for `jakes`: `Summary` → `Experience` → `Academic Experience` → `Education` → `Technical Skills` → `Languages` (with PT/EN localized headings).
   - Configurable PDF page size (`a4` or `letter`) passed into `@page { size: ...; }`.
2. **Persistence & Config**
   - `UserSearchConfig` (`app/data/search_config.json`) adds `default_resume_template: str = "jakes"` and `resume_page_size: Literal["a4", "letter"] = "a4"`.
   - `TailoredResumeRow` (`app/db.py`) adds `template_id: str = "jakes"` via idempotent `ALTER TABLE` in `init_db()`.
3. **API Contracts**
   - `GET /api/tailor/templates` returns `list[ResumeTemplateInfoSchema]`.
   - `POST /api/jobs/{job_id}/tailor` and `PATCH /api/jobs/{job_id}/tailor` accept optional `template_id`, validate via registry (HTTP `400` if unknown), apply configured `resume_page_size`, persist `template_id`, and return it in `TailorResponse`.
   - `GET /api/jobs/{job_id}` includes `template_id` in `tailored_resume`.
   - `PUT /api/config` validates `default_resume_template` against the registry.
4. **Frontend UI**
   - **Review Studio (`PdfPreviewPane`)**: compact template selector defaulting to the persisted resume template or user default; changing templates on an existing tailored resume triggers `PATCH /api/jobs/{job_id}/tailor` for instant PDF re-render without calling the LLM.
   - **Settings (`ResumeDefaultsCard`)**: allows selecting **Default Resume Template** and **PDF Page Size** (`A4` vs `US Letter`).
