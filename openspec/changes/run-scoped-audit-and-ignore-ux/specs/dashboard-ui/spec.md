# Spec Delta

## MODIFIED Requirements

### Requirement: Feature-Folder Orchestration and Reactive State
`App.tsx` and feature `*Page.tsx` / `ReviewStudioModal.tsx` MUST act as thin orchestrators (`<= 120` lines) using Preact Signals, TanStack Query v5, TanStack Table v8, and `@dnd-kit`. `ToastBanner` MUST render high-contrast error and success notifications in a clearly visible screen position, and `FormattedDescription` MUST render structured job descriptions with preserved headings, paragraphs, and lists.

#### Scenario: Top-level Command Center navigation
- **WHEN** the user switches between `Inbox`, `Tracker`, `Scraper`, `Profile`, and `Settings` in `App.tsx`
- **THEN** `activeTabSignal` renders the corresponding feature view and displays a pending badge on `Scraper` when `pending_llm_count > 0`

#### Scenario: Displaying error vs success toasts
- **WHEN** a mutation fails (e.g., empty `MasterProfile` on tailor)
- **THEN** `toastSignal` receives `variant: 'error'` and `ToastBanner` renders with high-contrast error styling

## ADDED Requirements

### Requirement: Run-Scoped Audit Log Dialog and Run Deletion
`ScrapeRunsTable` MUST provide a `...` row action menu on each scrape run with **View Audit Log** and **Delete Run** actions. Clicking **View Audit Log** MUST open a dialog displaying rejected/skipped jobs scoped to that `scrape_run_id` with Rescue (`SAVED`) and Blacklist actions. Clicking **Delete Run** MUST confirm with the user and invoke `DELETE /api/runs/{run_id}`.

#### Scenario: Opening a run's audit log dialog
- **WHEN** the user opens the `...` menu on a scrape run row and selects **View Audit Log**
- **THEN** a dialog opens showing the rejected/skipped jobs for that run with filter, Rescue, and Blacklist controls

#### Scenario: Deleting a scrape run from Recent Scrape Runs
- **WHEN** the user selects **Delete Run** from the `...` menu and confirms
- **THEN** the run is deleted via `DELETE /api/runs/{run_id}` and the runs list refreshes

### Requirement: Ignored Jobs Inspection and Restoration
`TriageInboxPage` MUST provide a status toggle (`New` vs `Ignored`) so users can inspect jobs marked `IGNORED` and restore any ignored job back to `NEW` or `SAVED`. Ignoring a job MUST display a toast explaining that the job is hidden from `New` and will not reappear in future scrapes.

#### Scenario: Ignoring a job from the Triage Inbox
- **WHEN** the user clicks **Ignore** or presses `X` on a job in `New`
- **THEN** the job's status becomes `IGNORED`, selection advances, and the toast clarifies it is hidden from `New` and skipped in future scrapes

#### Scenario: Viewing and restoring ignored jobs
- **WHEN** the user switches the Triage Inbox filter to `Ignored` and clicks **Restore** on a job
- **THEN** the job's status updates to `NEW` and it reappears in the `New` inbox
