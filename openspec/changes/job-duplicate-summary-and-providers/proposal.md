# Proposal

## Why

In `JobDetailPane`, listing every same-provider duplicate city/location as a link clutters the job header with dozens of irrelevant links. Users only need to know how many times the role repeated across locations and whether it also exists on other providers (such as LinkedIn or Workday).

## What Changes

- Replace the noisy list of same-provider location links in `JobDetailPane` with:
  1. A concise repetition indicator showing how many times the canonical role repeated (e.g., `Repeated 8x`).
  2. Links exclusively for **distinct other providers** (`sibling.provider !== detail.provider`), deduplicated per provider, so users can open alternative sources without same-provider location spam.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `dashboard-ui`: Display a repetition count and distinct cross-provider links instead of listing same-provider location duplicates in `JobDetailPane`.

## Impact

- Frontend: `web/src/features/triage/components/JobDetailPane.tsx` and frontend tests.
