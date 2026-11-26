# Proposal

## Why

Users triaging qualified openings in the Triage Inbox want to step through openings using Left/Right arrow keys (`ArrowLeft` / `ArrowRight`) in addition to `J` / `K`, enabling full keyboard-only triage without reaching for the mouse.

## What Changes

- Bind `ArrowRight` (move to next opening) and `ArrowLeft` (move to previous opening) in `useTriageKeyboard` and `KEY_NAME`.
- Update the keyboard shortcut legend in `TriageToolbar` so arrow navigation is discoverable alongside `J`/`K`.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `dashboard-ui`: Support `ArrowLeft` and `ArrowRight` keyboard navigation in the Triage Inbox while preserving input focus and modal guards.

## Impact

- Frontend: `web/src/lib/constants.ts`, `web/src/features/triage/hooks/useTriageKeyboard.ts`, `web/src/features/triage/components/TriageToolbar.tsx`, and unit tests.
