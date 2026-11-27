# Spec Delta

## ADDED Requirements

### Requirement: Visual Distinction Between Modal Triggers and Action Buttons
The Dashboard UI MUST visually distinguish buttons that open a modal/dialog (e.g., **Job Description**) from buttons that execute a state-mutating action (e.g., **Regenerate**, **Re-render PDF**, **Ready to Apply**), and this convention MUST be documented in `web/AGENTS.md`.

#### Scenario: Rendering modal-opening buttons
- **WHEN** a button opens an informational modal or dialog (such as **Job Description** in `ReviewStudioHeader`)
- **THEN** it uses neutral/secondary dialog-trigger styling with a clear dialog/view indicator rather than primary action styling

### Requirement: Profile Sync Button Lifecycle and Post-Sync Navigation Card
`ResumeImporterCard` MUST shorten the scraper-sync button label, hide the sync button once the current parsed preview has been synced, and display a confirmation card offering direct navigation to the **Scraper** view.

#### Scenario: Syncing parsed suggestions to Scraper
- **WHEN** the user clicks the sync button after parsing a resume
- **THEN** the sync button disappears for that parsed preview and a confirmation card appears with a button to navigate to the **Scraper** tab

### Requirement: Compact Profile Text Sizing
Profile form controls and card headings (`IdentitySummaryCard`, `ResumeImporterCard`) MUST use compact, proportional typography and textarea heights without oversized text blocks.

#### Scenario: Viewing Master Profile cards
- **WHEN** the user opens the **Profile** tab
- **THEN** the sync trigger, summary textarea, and card headers fit cleanly within the viewport without oversized text or layout clutter
