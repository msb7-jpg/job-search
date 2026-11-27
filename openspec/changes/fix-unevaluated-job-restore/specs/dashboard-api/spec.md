# Spec Delta

## ADDED Requirements

### Requirement: Restored Inbox Job Visibility
When a user restores an `IGNORED` job back to `NEW` via `PATCH /api/jobs/{job_id}/status`, the API MUST preserve its visibility in the `New` inbox listing even if the job has no LLM evaluation or has `llm_status` equal to `PENDING` or `REJECTED`.

#### Scenario: Restoring an unevaluated or pending job
- **WHEN** `PATCH /api/jobs/{job_id}/status` transitions an `IGNORED` job with `evaluation=null` or `llm_status="PENDING"` to `NEW`
- **THEN** subsequent `GET /api/jobs` requests for the `New` inbox include that job in the returned items
- **AND** un-restored jobs with `llm_status` equal to `PENDING` or `REJECTED` remain excluded from the `APPROVED` inbox view

#### Scenario: Restoring an LLM-rejected job
- **WHEN** `PATCH /api/jobs/{job_id}/status` transitions an `IGNORED` job with `llm_status="REJECTED"` to `NEW`
- **THEN** the job appears in the `New` inbox listing with its original `evaluation` metadata intact
