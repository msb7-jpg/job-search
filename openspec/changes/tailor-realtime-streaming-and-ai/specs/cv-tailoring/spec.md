# Spec Delta

## ADDED Requirements

### Requirement: Backend-Driven Progress Events for Tailoring and Parsing
`generate_tailored_diff()` and `parse_resume_with_llm()` MUST accept an optional progress callback/emitter that emits structured stage events (stage key, status, and concise insight lines) as each backend phase executes, without altering their final return contracts.

#### Scenario: Emitting tailoring stages
- **WHEN** `generate_tailored_diff()` runs with a progress callback
- **THEN** it emits ordered stage events as profile loading, JD rubric/AI evaluation, diff generation, and PDF rendering execute

#### Scenario: Emitting resume parsing stages
- **WHEN** `parse_resume_with_llm()` runs with a progress callback
- **THEN** it emits ordered stage events for text extraction, LLM structuring, and validation before returning `ParsedResumeResult`

### Requirement: AI-Evaluated Tailor Sections Beyond Keyword Match
`generate_tailored_diff()` and `compute_ats_breakdown()` MUST use LLM-produced structured semantic mappings and readability assessments—rather than raw LLM-invented numeric scores—for `Skills Alignment`, `Experience Relevance`, `Qualifications Match`, and `Formatting & Readability`, while Python deterministically computes all section scores (`0–100`), `delta` values, `Keyword Match`, PDF page limits, and anti-hallucination verification.

#### Scenario: Semantic skill mapping with deterministic scoring
- **WHEN** a resume is tailored for a job description
- **THEN** `JdRubric` maps required skills semantically against the candidate's skills and bullets (handling synonyms and varied phrasing) and `compute_ats_breakdown()` computes `Skills Alignment` `score`, `delta`, `matched_items`, and `missing_items` deterministically in Python

#### Scenario: Verified evidence and hybrid readability
- **WHEN** `compute_ats_breakdown()` evaluates `Experience Relevance`, `Qualifications Match`, and `Formatting & Readability`
- **THEN** `Experience Relevance` and `Qualifications Match` scores are computed deterministically from verified `JdResponsibility` bullet IDs and `JdQualification` items, and `Formatting & Readability` combines deterministic layout/hallucination/contact checks with LLM text-readability checks
