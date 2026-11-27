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
`generate_tailored_diff()` and `compute_ats_breakdown()` MUST use LLM-produced structured evaluation for `Experience Relevance`, `Skills Alignment`, `Qualifications Match`, and `Formatting & Readability` (with deterministic anti-hallucination verification), while `Keyword Match` remains deterministic.

#### Scenario: AI evaluation informs non-keyword ATS sections
- **WHEN** a resume is tailored for a job description
- **THEN** `Experience Relevance`, `Skills Alignment`, `Qualifications Match`, and `Formatting & Readability` reflect AI-assessed evidence, gaps, and scores rather than static placeholder heuristics
