# Delta Specification: CV Tailoring

## MODIFIED Requirements

### Requirement: MasterProfile and Constrained TailoredDiff
Candidate identity, experience bullets (with stable `bullet_id`s), education, academic experiences/monitorias, skills, and `qa_vault` MUST live in `app/data/master_profile.json` (`MasterProfile`). `POST /api/jobs/{job_id}/tailor` MUST return an HTTP 4xx error (not 2xx) when `MasterProfile` is empty, `parse_resume_with_llm()` MUST reliably extract academic experiences and monitorias into `MasterProfile`, and `TailoredDiff` MUST separate verbatim bullet selection (`selected_bullet_ids`) from justified exception rewrites (`bullet_rewrites` with `text`, `reason`, and `target_term`) while enforcing resume-wide deduplication and preserving factual details.

#### Scenario: Anti-hallucination verification
- **WHEN** `verify_tailored_diff()` checks a `TailoredDiff`
- **THEN** it flags unknown `bullet_id`s and newly invented numeric metrics/percentages as `VerificationWarning` items

#### Scenario: Verbatim selection by default with justified rewrites
- **WHEN** `generate_tailored_diff()` selects bullets in `selected_bullet_ids`
- **THEN** bullets omitted from `bullet_rewrites` render verbatim from `MasterProfile`, and any entry in `bullet_rewrites` includes a non-empty `reason` and `target_term` without removing factual technologies, context, or metrics from the original bullet

#### Scenario: Resume-wide deduplication guardrail
- **WHEN** a same-language entry in `bullet_rewrites` targets a `target_term` already present in another selected bullet or `selected_skill_groups`, or produces text identical to the original bullet
- **THEN** identical-text rewrites are dropped back to unchanged and `verify_tailored_diff()` flags a `redundant_rewrite` `VerificationWarning` for duplicated `target_term` coverage

#### Scenario: Tailoring with empty MasterProfile
- **WHEN** `POST /api/jobs/{job_id}/tailor` is called while `MasterProfile` has no identity/experiences
- **THEN** the API returns HTTP `400` with a clear error detail so the UI displays an error notification

#### Scenario: Parsing resume via LLM
- **WHEN** a user uploads a PDF, Markdown, or text resume to `POST /api/profile/parse`
- **THEN** `parse_resume_with_llm()` extracts text, handles LLM response formatting/timeouts cleanly, and returns a valid `ParsedResumeResult`

#### Scenario: Parsing academic experience and monitorias
- **WHEN** a resume containing university education and academic monitorias/projects is parsed via `parse_resume_with_llm()`
- **THEN** those entries are preserved in `MasterProfile` with stable IDs so they can be selected and tailored

### Requirement: Chromium ATS PDF Rendering and Page Guardrail
`render_tailored_resume_pdf()` (`app/tailor/renderer.py`) MUST render the Jinja2 template (`resume.html.j2`) from `selected_bullet_ids` and `bullet_rewrites` via shared `render_html_to_pdf()` and surface an overflow warning only when page count exceeds **2 pages**.

#### Scenario: Serving tailored resume PDF
- **WHEN** `GET /api/jobs/{job_id}/resume.pdf` is requested
- **THEN** the generated PDF is served inline/downloadable and page overflow warnings are surfaced if page count exceeds the configured limit

#### Scenario: 2-page resume passes guardrail
- **WHEN** a rendered tailored resume PDF is 1 or 2 pages long
- **THEN** no page-overflow `VerificationWarning` is emitted; an overflow warning is emitted only when `len(pages) > 2`

## ADDED Requirements

### Requirement: Hybrid ATS Section Scoring and JD Rubric
`TailoredDiff` MUST persist a structured `jd_rubric` (`ats_keywords`, `required_skills`, `responsibilities`, `qualifications`) extracted during tailoring, and `compute_ats_breakdown()` (`app/tailor/scoring.py`) MUST compute 5 semantically distinct deterministic section scores (`Keyword Match`, `Skills Alignment`, `Experience Relevance`, `Qualifications Match`, `Formatting & Readability`) with Unicode normalization across Portuguese and English text.

#### Scenario: Five distinct ATS score sections from persisted JD rubric
- **WHEN** `compute_ats_breakdown()` evaluates a `MasterProfile` and `TailoredDiff` containing `jd_rubric`
- **THEN** `Keyword Match` compares `ats_keywords` across original vs tailored resume text, `Skills Alignment` evaluates `required_skills`, `Experience Relevance` checks `responsibilities` backed by `selected_bullet_ids`, `Qualifications Match` evaluates formal `qualifications`, and `Formatting & Readability` checks deterministic page/warning/summary/contact rules

#### Scenario: Portuguese and English Unicode normalization
- **WHEN** job descriptions or resumes contain accented Portuguese words (such as `técnico`, `código`, `integração`, `práticas`) and common PT/EN stopwords
- **THEN** tokenization normalizes Unicode diacritics without splitting accented words into fragments and excludes stopwords from matched/missing keywords

#### Scenario: Deterministic score recalculation on manual edit
- **WHEN** the user saves manual edits via `PATCH /api/jobs/{job_id}/tailor`
- **THEN** the API recomputes all 5 section scores deterministically using the persisted `jd_rubric` without invoking the LLM
