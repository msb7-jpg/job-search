# Design

## Context

See `proposal.md` for motivation. Two UI polish gaps were identified:
1. `Job Description` in `ReviewStudioHeader` uses `variant="outline"` identically to `Re-render PDF`, making it unclear which buttons open a dialog vs. trigger a mutation.
2. In `ResumeImporterCard`, `Sync Suggested Queries & Skills to Scraper` has a long label, stays visible after syncing, and gives no quick way to jump to the `Scraper` tab to verify the synced queries/skills.

## Goals / Non-Goals

**Goals:**
- Establish a clear, repeatable UI rule in `web/AGENTS.md` (and `docs/PATTERNS.md` if applicable): modal/dialog triggers use `variant="ghost"` or `variant="secondary"` with a subtle `ExternalLink`/`PanelRightOpen`/`Eye` or `...` cue (never `primary` or action-mutation styling), while mutation/action buttons use `primary`, `default`, or `outline` with action icons.
- Hide the Profile sync button after `syncSuggestionsToConfig()` succeeds, and render a compact emerald confirmation card with a `"Go to Scraper"` button that sets `activeTabSignal.value = 'scraper'`.
- Tighten oversized text/textarea sizing in Profile (`IdentitySummaryCard` / `ResumeImporterCard`).

**Non-Goals:**
- Changing backend API endpoints or `MasterProfile` schemas.

## Decisions

- **Synced state tracking in `ProfileStudioPage`**: Track `hasSyncedPreview` signal (reset to `false` whenever `handleParse` succeeds with a new `parsedPreview`, set to `true` in `syncSuggestionsToConfig` `onSuccess`).
- **Button differentiation rule**: Document in `web/AGENTS.md` under a new `Modal vs. Action Buttons` bullet so future components follow the same convention.

## Risks / Trade-offs

- **Minimal risk**: Purely presentational/stateful UI polish; `make check` (`tsc`, `eslint`, `fallow`) will verify no unused props or dead code remain.
