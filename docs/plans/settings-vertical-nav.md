# Settings Vertical Navigation Redesign

## Problem
`SettingsPage.tsx` rendered 8 cards simultaneously in a 2-column grid, mixing unrelated concerns (PDF layout, seniority filters, company blacklist, scraper queries, primary skill, regex normalization, and scoring rules).

## Solution
Refactor `SettingsPage.tsx` into a unified two-pane container card with a 5-section vertical sidebar (`SETTINGS_SECTION` in `web/src/lib/constants.ts`, synced to `?section=` in `web/src/state/urlSync.ts`):
1. **Filters & Blacklist** (default) — `ThresholdsCard` + `BlacklistCard`
2. **Search Queries** — `SearchQueriesSection` (`queries_jobs`, `queries_ats`, `termos_cargo_inhire`)
3. **Skills & Aliases** — `SkillsNormalizationSection` (`primary_skill` + `skills_map`)
4. **Scoring Rules** — `ScoringRulesCard` (`regras_pontuacao`)
5. **Resume & PDF** — `ResumeDefaultsCard` (`default_resume_template`, `resume_page_size`)

## UX Details
- Global **Save Settings** and **Discard** buttons remain in the page header.
- Each vertical tab displays an item count pill and an amber unsaved dot when its fields differ from the persisted server config (`sectionState.ts`).
- Collapses into a horizontal scrollable tablist on mobile viewports (`< md`).
