# Delta Specification: Dashboard UI

## MODIFIED Requirements

### Requirement: Feature-Folder Orchestration and Reactive State
`App.tsx` and feature `*Page.tsx` / `ReviewStudioModal.tsx` MUST act as thin orchestrators (`<= 120` lines) using Preact Signals, TanStack Query v5, TanStack Table v8, and `@dnd-kit`. `ToastBanner` MUST render high-contrast error and success notifications in a clearly visible screen position, `FormattedDescription` MUST render structured job descriptions with preserved headings, paragraphs, and lists, and `ProfileStudioPage` MUST provide modular editor cards (`<= 200` lines each) for managing work experiences, personal/portfolio projects (with `pinned` toggle, `url`, and `tech_stack`), academic experiences/monitorias, skill groups, and bullet/tag CRUD.

#### Scenario: Top-level Command Center navigation
- **WHEN** the user switches between `Inbox`, `Tracker`, `Audit Log`, `Scraper`, `Profile`, and `Settings` in `App.tsx`
- **THEN** `activeTabSignal` renders the corresponding feature view and displays a pending badge on `Scraper` when `pending_llm_count > 0`

#### Scenario: Displaying error vs success toasts
- **WHEN** a mutation fails (e.g., empty `MasterProfile` on tailor)
- **THEN** `toastSignal` receives `variant: 'error'` and `ToastBanner` renders with high-contrast error styling

#### Scenario: Managing projects, academic experiences, skills, and bullets in Profile Studio
- **WHEN** the user opens the `Profile` tab and adds or edits a project (`ProjectEntry`), academic experience, skill group, or bullet/tag and saves `MasterProfile`
- **THEN** `PUT /api/profile` persists the updated pool with deterministic IDs and subsequent tailoring runs include the updated entries
