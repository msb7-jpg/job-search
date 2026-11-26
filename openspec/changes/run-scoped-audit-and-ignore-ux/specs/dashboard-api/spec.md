# Spec Delta

## ADDED Requirements

### Requirement: Run-Scoped Job Filtering and Run Deletion
`GET /api/jobs` MUST accept an optional `scrape_run_id` query parameter to filter jobs originating from a specific scrape run. `DELETE /api/runs/{run_id}` MUST delete the specified scrape run and its associated rejected or untriaged (`NEW`) jobs while preserving active applications, returning `404` if the run does not exist and `409` if the run is currently `RUNNING`.

#### Scenario: Filtering rejected jobs by scrape run
- **WHEN** `GET /api/jobs?scrape_run_id=12&llm_status=REJECTED,SKIPPED` is requested
- **THEN** only rejected or skipped jobs associated with `scrape_run_id = 12` are returned

#### Scenario: Deleting a completed scrape run
- **WHEN** `DELETE /api/runs/12` is requested for a non-running run
- **THEN** the API deletes the run and its rejected/untriaged jobs, preserves active applications, and returns `200` with deleted counts

#### Scenario: Deleting an active run is rejected
- **WHEN** `DELETE /api/runs/12` is requested while the run status is `RUNNING`
- **THEN** the API returns `409` Conflict without modifying data
