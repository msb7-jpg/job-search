# Tasks

## 1. Modal vs. Action Button Rule & Header Update

- [ ] 1.1 Document the **Modal vs. Action Buttons** UI convention in `web/AGENTS.md` (and `docs/PATTERNS.md` if referenced) distinguishing dialog triggers from state-mutating actions
- [ ] 1.2 Update the **Job Description** button in `web/src/features/review/components/ReviewStudioHeader.tsx` (and any matching dialog triggers) to use the documented dialog-trigger styling

## 2. Profile Sync Lifecycle, Navigation Card & Text Polish

- [ ] 2.1 Track `hasSyncedPreview` in `ProfileStudioPage.tsx` (reset on new parse, set on sync success), shorten the sync button label in `ResumeImporterCard.tsx`, and hide the sync button once synced
- [ ] 2.2 Render a post-sync confirmation card in `ResumeImporterCard.tsx` with a **Go to Scraper** button that navigates to the `Scraper` tab via `activeTabSignal`
- [ ] 2.3 Compact oversized text/textarea sizing in `IdentitySummaryCard.tsx` and `ResumeImporterCard.tsx` and verify `make check` exits `0`
