# Design

## Context

See `proposal.md` for motivation and scope. Resume PDFs are rendered locally via Jinja2 templates and Headless Chromium (`app/exporters/pdf_exporter.py`) with `pypdf` enforcing the 2-page ATS guardrail (`docs/adr/0003-constrained-diff-tailoring-and-chromium-pdf.md`). The host environment already provides Latin Modern Roman and Latin Modern Roman Caps system fonts.

## Goals / Non-Goals

**Goals:**
- Provide a clean registry (`app/tailor/template_registry.py`) so adding a new resume template requires only adding a `.html.j2` file and one registry entry.
- Achieve authentic LaTeX Jake's Resume typography and density in Chromium with zero new runtime dependencies.
- Keep template switching instantaneous by reusing the existing `PATCH /api/jobs/{job_id}/tailor` re-render path without invoking the LLM.
- Allow configuring default template and page size (`a4` / `letter`) in `UserSearchConfig` and Settings.

**Non-Goals:**
- Introducing LaTeX (`pdflatex`/`xelatex`) or Typst toolchains.
- Building a custom drag-and-drop visual resume template builder.

## Decisions

1. **Registry-backed HTML/CSS templates over LaTeX/Typst**: Reuse Jinja2 + Headless Chromium with system-installed Latin Modern Roman fonts to avoid external toolchain dependencies and preserve offline determinism.
2. **Idempotent SQLite column migration**: Add `template_id TEXT NOT NULL DEFAULT 'jakes'` to `tailored_resumes` in `app/db.py:init_db()`, matching the existing schema evolution pattern without introducing Alembic.
3. **Template selector placement in `PdfPreviewPane`**: Placing the `<select aria-label="Resume template">` directly in the PDF preview toolbar keeps `ReviewStudioHeader.tsx` uncluttered and associates template choice directly with the live PDF preview.
4. **Config-level page size (`a4` | `letter`)**: Store `resume_page_size` and `default_resume_template` in `UserSearchConfig` (`search_config.json`) rather than per-job state so all generated resumes inherit the user's regional paper format automatically.

## Risks / Trade-offs

- **System font availability on other hosts** → Mitigated with a clean serif fallback stack (`"Latin Modern Roman", "LM Roman 10", "Liberation Serif", Georgia, "Times New Roman", serif`).
- **Existing `tailored_resumes` rows without `template_id`** → Mitigated by `DEFAULT 'jakes'` in the `ALTER TABLE` migration and fallback resolution in `app/api/routers/jobs.py` and `tailor.py`.
