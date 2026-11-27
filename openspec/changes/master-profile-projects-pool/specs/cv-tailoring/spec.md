# Delta Specification: CV Tailoring

## MODIFIED Requirements

### Requirement: MasterProfile and Constrained TailoredDiff
Candidate identity, experience bullets (with stable `bullet_id`s), personal/portfolio `projects` (with `pinned` flag, `tech_stack`, `url`, and stable `proj_*` bullet IDs), education, academic experiences/monitorias, skills, and `qa_vault` MUST live in `app/data/master_profile.json` (`MasterProfile`). `POST /api/jobs/{job_id}/tailor` MUST return an HTTP 4xx error (not 2xx) when `MasterProfile` is empty, `parse_resume_with_llm()` MUST reliably parse uploaded resumes (including projects) into `ParsedResumeResult`, and `generate_tailored_diff()` MUST evaluate the full `projects` pool so `pinned` projects are prioritized and non-pinned projects are selected on demand when they match the target job description.

#### Scenario: Anti-hallucination verification
- **WHEN** `verify_tailored_diff()` checks a `TailoredDiff`
- **THEN** it flags unknown `bullet_id`s and newly invented numeric metrics/percentages as `VerificationWarning` items across work, academic, and project bullets

#### Scenario: Tailoring with empty MasterProfile
- **WHEN** `POST /api/jobs/{job_id}/tailor` is called while `MasterProfile` has no identity/experiences/projects
- **THEN** the API returns HTTP `400` with a clear error detail so the UI displays an error notification

#### Scenario: Parsing resume via LLM
- **WHEN** a user uploads a PDF, Markdown, or text resume to `POST /api/profile/parse`
- **THEN** `parse_resume_with_llm()` extracts text, handles LLM response formatting/timeouts cleanly, and returns a valid `ParsedResumeResult` including extracted `projects` with deterministic `proj_*` IDs

#### Scenario: Selecting relevant non-pinned projects on demand
- **WHEN** `MasterProfile.projects` contains non-pinned portfolio projects matching technologies or domain requirements in a target job description
- **THEN** `generate_tailored_diff()` includes the matching `proj_*` bullet IDs in `selected_bullet_ids` while omitting unrelated pool projects

### Requirement: Chromium ATS PDF Rendering and Page Guardrail
`render_tailored_resume_pdf()` (`app/tailor/renderer.py`) MUST render the Jinja2 template (`resume.html.j2`) via shared `render_html_to_pdf()`, conditionally include the `Selected Projects` / `Projetos` section only when project bullets are selected, and check page count.

#### Scenario: Serving tailored resume PDF
- **WHEN** `GET /api/jobs/{job_id}/resume.pdf` is requested
- **THEN** the generated PDF is served inline/downloadable and page overflow warnings are surfaced if page count exceeds the configured limit

#### Scenario: Conditional Projects section in rendered PDF
- **WHEN** `selected_bullet_ids` contains no `proj_*` IDs
- **THEN** `resume.html.j2` omits the Projects section completely, and when one or more `proj_*` IDs are selected it renders only those projects and bullets
