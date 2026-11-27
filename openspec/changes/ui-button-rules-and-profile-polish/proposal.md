# Proposal

## Why

1. **Ambiguous modal vs. action buttons**: In `ReviewStudioHeader`, the `Job Description` button looks like an action-executing button rather than a dialog trigger. The UI needs a clear, documented rule differentiating modal-opening buttons from action-executing buttons.
2. **Profile Sync button & oversized text**: In `ResumeImporterCard`, the `Sync Suggested Queries & Skills to Scraper` button has an overly long label, remains visible after syncing, and provides no post-sync navigation card to inspect the synced Scraper configuration. Additionally, oversized text/controls in the Profile view need tightening.

## What Changes

- **Modal vs. Action button rule**: Document a clear UI convention in `web/AGENTS.md` / `docs/PATTERNS.md` distinguishing modal/dialog-opening triggers (e.g., secondary/ghost styling + subtle dialog/external indicator) from state-mutating action buttons, and apply it to `Job Description` in `ReviewStudioHeader` (and any matching triggers).
- **Profile Sync button lifecycle & post-sync card**: Shorten the `Sync Suggested Queries & Skills to Scraper` button label, hide the sync button once synced for the current parsed preview, and display a confirmation card with an option to navigate directly to the Scraper screen.
- **Profile text/layout polish**: Compact oversized text/textarea sizing in Profile cards (`IdentitySummaryCard` / `ResumeImporterCard`) for cleaner visual hierarchy.

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `dashboard-ui`: Distinguish modal-opening buttons from action buttons, hide the Profile sync button after sync with a post-sync Scraper navigation card, and tighten Profile text sizing.

## Impact

- `web/AGENTS.md` and `docs/PATTERNS.md` (UI button convention)
- `web/src/features/review/components/ReviewStudioHeader.tsx`
- `web/src/features/profile/ProfileStudioPage.tsx`, `web/src/features/profile/components/ResumeImporterCard.tsx`, `web/src/features/profile/components/IdentitySummaryCard.tsx`
