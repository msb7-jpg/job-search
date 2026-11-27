# ADR 0003: Constrained Diff-Based Tailoring & Headless Chromium PDF

- **Status:** Accepted
- **Date:** 2026-11-25

## Context
Free-form LLM resume generation risks fabricating companies, dates, job titles, and metrics. Meanwhile, introducing Typst for PDF rendering would add a new external toolchain when Headless Chromium HTML-to-PDF was already working in `app/exporters/pdf_exporter.py`.

## Decision
1. **Structured `MasterProfile` (`app/data/master_profile.json`):** Immutable facts (identity, companies, titles, dates, education) and experience/academic bullets with stable `bullet_id`s.
2. **Constrained `TailoredDiff`:** The LLM only outputs summary, skill ordering, `selected_bullet_ids`, justified `bullet_rewrites`, `jd_rubric`, and honest missing-keyword notes.
3. **Deterministic Guardrails:** `verify_tailored_diff()` flags unknown `bullet_id`s and newly invented numbers/percentages; `render_tailored_resume_pdf()` renders `resume.html.j2` via shared Chromium `render_html_to_pdf()` and flags `> 2` pages via `pypdf`.

## Consequences
- Structural hallucinations (fake employers/dates/titles) are impossible by design.
- Reuses existing Chromium + Jinja2 stack with zero new PDF dependencies.
