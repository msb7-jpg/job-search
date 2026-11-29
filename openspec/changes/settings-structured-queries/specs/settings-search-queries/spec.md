# Settings Search Queries Specification

Created: 2026-11-28T18:30:00-03:00

## Purpose

Defines structured management, per-query run yield visibility, row-level actions, and overflow-safe dry-run probing for search queries in Settings.

## ADDED Requirements

### Requirement: Structured per-query list management

The Settings Search Queries view SHALL display `queries_jobs`, `queries_ats`, and `termos_cargo_inhire` as separate structured lists of individual query rows rather than multiline textareas. Each group SHALL provide an inline input to add a new non-empty query (via Enter key or Add button), preventing duplicate entries (case-insensitive) within the same group.

#### Scenario: Adding a query with Enter key

- **WHEN** a user types a non-empty query into a group's add-query input and presses `Enter`
- **THEN** the query is appended to that group's draft list, the input clears, and the Settings unsaved-changes indicator becomes active

#### Scenario: Preventing duplicate query addition

- **WHEN** a user attempts to add a query that already exists in the same group (ignoring case and leading/trailing whitespace)
- **THEN** the system SHALL NOT append a duplicate entry and SHALL inform the user via a toast notification

### Requirement: Row action menu and double-click inline edit

Each query row SHALL render a right-aligned `...` action menu containing `Test query` and `Delete` actions, and SHALL enter inline edit mode when the user double-clicks the query text.

#### Scenario: Deleting a query from the row menu

- **WHEN** a user opens the `...` menu on a query row, selects `Delete`, and confirms in the confirmation dialog
- **THEN** that query is removed from the group's draft list and a toast notification confirms the removal

#### Scenario: Editing a query inline via double-click

- **WHEN** a user double-clicks a query row's text
- **THEN** the row enters an inline edit state allowing the user to update the query text (`Enter` or Save commits non-empty, non-duplicate changes and shows a toast confirmation; `Escape` or Cancel restores the previous text)

#### Scenario: Testing a query directly from the row menu

- **WHEN** a user opens the `...` menu on a query row and selects `Test query`
- **THEN** the Query Probe dialog opens pre-filled with that row's target provider (`jobs`, `ats`, or `inhire`) and query text

### Requirement: Historical per-query run yield metrics

The system SHALL record the number of jobs returned/matched per query during each scrape run and expose aggregated statistics per `(target, query_text)` via `GET /api/config/query-stats`. Each query row in Settings SHALL display its overall average jobs per run (`~N/run`, or `—` when no runs exist for that query), and hovering over the metric SHALL display a tooltip with the total jobs found and number of runs recorded for that query.

#### Scenario: Displaying average yield and hover breakdown

- **WHEN** a query has recorded stats from 4 scrape runs totaling 48 jobs
- **THEN** the query row displays an average badge of `~12/run` and its hover tooltip displays `Total: 48 jobs across 4 runs`

#### Scenario: Displaying unrun query state

- **WHEN** a newly added or never-executed query has no recorded run stats
- **THEN** the query row displays `—` with a tooltip indicating no runs have been recorded yet

### Requirement: Overflow-safe Query Probe dialog

The Query Probe dialog (`QueryProbeDialog`) SHALL constrain its content within its modal width and viewport height (`overflow-x-hidden`, `min-w-0` on grid children, and vertical scrolling when needed) so that long queries, warning banners, and sample job rows never overflow outside the dialog bounds.

#### Scenario: Long query and sample results inside dialog

- **WHEN** a user enters or pre-fills a long boolean query and views 5 sample postings in `QueryProbeDialog`
- **THEN** all dialog sections, inputs, and sample rows truncate or wrap cleanly inside the dialog border without horizontal overflow
