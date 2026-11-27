# Spec Delta

## ADDED Requirements

### Requirement: Cross-Provider Sibling and Repetition Summary
When a job has canonical siblings (`siblings.length > 0`), `JobDetailPane` MUST display a concise repetition count across postings/locations (e.g., `Repeated Nx`) and MUST only render clickable sibling links for **distinct other providers** (`sibling.provider !== detail.provider`), omitting same-provider location duplicates.

#### Scenario: Job repeated across multiple locations on the same provider
- **WHEN** a job has 7 siblings all from the same provider as `detail.provider`
- **THEN** `JobDetailPane` displays a repetition count badge/summary (`Repeated 8x` / `7 other locations`) without rendering a list of same-provider city links

#### Scenario: Job also found on other providers
- **WHEN** a job has siblings on `LinkedIn` and `Workday` in addition to same-provider duplicates
- **THEN** `JobDetailPane` displays the repetition count and renders one clickable link per distinct other provider (`LinkedIn`, `Workday`)
