# Tasks

## 1. Keyboard Navigation Implementation

- [ ] 1.1 Add `ARROW_LEFT` (`'arrowleft'`) and `ARROW_RIGHT` (`'arrowright'`) constants to `KEY_NAME` in `web/src/lib/constants.ts` and bind them in `useTriageKeyboard.ts` to `onMoveSelection(-1)` and `onMoveSelection(1)`.
- [ ] 1.2 Update the shortcut legend in `web/src/features/triage/components/TriageToolbar.tsx` to show arrow navigation (`[←/→]` / `[J/K] Navigate`).
- [ ] 1.3 Add unit/component test coverage verifying `ArrowRight`/`ArrowLeft` advance/retreat selection and are ignored when typing in inputs or when Review Studio is open.

## 2. Verification

- [ ] 2.1 Run `make check` and confirm exit code `0`.
