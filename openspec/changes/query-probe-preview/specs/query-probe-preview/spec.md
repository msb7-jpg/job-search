# Spec Delta

## Purpose

Enables users to test a single search query on demand from Settings to inspect how many opportunities a provider returns before saving it, while protecting external job boards from rate limits and IP blocks. (Created: 2026-11-28T11:20:00-03:00)

## ADDED Requirements

### Requirement: Single-query dry-run probe returns opportunity count and preview
The system SHALL provide a query probe endpoint and UI control that executes a single search query against the selected provider category (`jobs`, `ats`, or `inhire`) and returns the opportunity count, a bounded sample of matching job titles and companies, and execution latency without persisting jobs or calling the LLM.

#### Scenario: Successful probe for a job board query
- **WHEN** the user submits a non-empty query for the `jobs` target in Settings → Search Queries
- **THEN** the system queries LinkedIn for that single term, returns the count of matching jobs and up to 5 preview items (`title`, `company`, `location`, `url`), and writes zero rows to SQLite

#### Scenario: Empty or whitespace-only query rejected
- **WHEN** the user attempts to probe an empty or whitespace-only query
- **THEN** the probe action is disabled in the UI and the backend rejects empty queries with HTTP 422

#### Scenario: Zero opportunities returned
- **WHEN** a valid probe returns zero matching jobs
- **THEN** the UI displays a clear zero-result summary (`0 opportunities found`) without treating the response as an error

### Requirement: Rate-limit and block warnings are visible before probing
The system SHALL display a persistent warning in the Query Probe UI informing users that repeated probe requests—especially against LinkedIn—can trigger temporary IP blocks or HTTP 429 rate limits.

#### Scenario: Warning banner visible inside Query Probe dialog
- **WHEN** the user opens the Query Probe dialog from Settings → Search Queries
- **THEN** a visible rate-limit warning banner is rendered inside the dialog before any probe is executed

### Requirement: Cooldown guardrail prevents rapid repeated probes
The system SHALL enforce a per-target cooldown window between consecutive probe requests on the backend and display the remaining cooldown in the UI.

#### Scenario: Cooldown blocks rapid consecutive probe
- **WHEN** a user triggers a second probe for the same target before the cooldown window expires
- **THEN** the backend returns HTTP 429 with `Retry-After` seconds and the UI disables the **Test Query** button with a countdown until ready

#### Scenario: Upstream provider rate-limit or network failure
- **WHEN** the upstream job board returns HTTP 429 or times out during a probe
- **THEN** the system returns a structured error indicating the upstream rate limit or timeout without crashing or modifying saved `search_config.json`

### Requirement: Quick-add tested query to draft configuration
The system SHALL allow the user to append a successfully probed query directly into the corresponding draft query list (`queries_jobs`, `queries_ats`, or `termos_cargo_inhire`) without duplicates, leaving global **Save Settings** in control of persistence.

#### Scenario: Add tested query to draft list
- **WHEN** the user clicks **Add to list** after probing a query not yet present in the target list
- **THEN** the query is appended to the draft textarea and marks Settings as having unsaved changes
