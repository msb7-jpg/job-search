# Spec Delta

## ADDED Requirements

### Requirement: SSE Streaming for Resume Tailoring and Parsing
The API MUST provide SSE streaming endpoints for resume tailoring (`POST /api/jobs/{job_id}/tailor/stream`) and resume parsing (`POST /api/profile/parse/stream`) that stream real-time backend stage events and emit the final result payload or structured error event.

#### Scenario: Streaming tailoring progress over SSE
- **WHEN** the client initiates tailoring via `POST /api/jobs/{job_id}/tailor/stream`
- **THEN** the server streams `stage` SSE events as backend steps complete and finishes with a `complete` event containing the tailored resume response (or an `error` event on failure)

#### Scenario: Streaming resume parsing progress over SSE
- **WHEN** the client uploads or pastes a resume to `POST /api/profile/parse/stream`
- **THEN** the server streams `stage` SSE events during extraction and LLM parsing and finishes with a `complete` event containing `ParsedResumeResult` (or an `error` event on failure)
