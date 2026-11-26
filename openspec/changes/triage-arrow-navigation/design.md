# Design

## Context

`useTriageKeyboard` (`web/src/features/triage/hooks/useTriageKeyboard.ts`) currently maps `KEY_NAME.NEXT` (`j`) and `KEY_NAME.PREV` (`k`) to `onMoveSelection(1)` and `onMoveSelection(-1)`. Note that `event.key.toLowerCase()` is used for lookup, so `ArrowRight` becomes `'arrowright'` and `ArrowLeft` becomes `'arrowleft'`.

## Goals / Non-Goals

**Goals:**
- Support `ArrowRight` (`+1`) and `ArrowLeft` (`-1`) in `useTriageKeyboard` alongside `J` / `K`.
- Display arrow shortcuts in `TriageToolbar`.

**Non-Goals:**
- Changing Kanban or modal keyboard behavior.

## Decisions

1. **Key normalization in `KEY_NAME` and `useTriageKeyboard`**:
   - *Choice*: Add `ARROW_RIGHT: 'arrowright'` and `ARROW_LEFT: 'arrowleft'` (or match `event.key` directly before `.toLowerCase()`, or store lowercase `'arrowright'`/`'arrowleft'` in `KEY_NAME`) in `web/src/lib/constants.ts`, and add both entries to the `actions` `Map` in `useTriageKeyboard.ts`.
   - *Rationale*: Reuses the existing `FORM_INPUT_TAGS` and `isReviewStudioOpen` guards with zero extra branching and keeps `useTriageKeyboard.ts` well under 200 lines.

## Risks / Trade-offs

- **Horizontal scrolling or input cursor**: Because `isTypingInInput` already returns early when focus is in `INPUT`/`TEXTAREA`/`SELECT`, `ArrowLeft`/`ArrowRight` will never hijack text cursor movement inside search or form fields.
