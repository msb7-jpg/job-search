# Tasks

## 1. Duplicate Summary & Cross-Provider Links

- [x] 1.1 Update `web/src/features/triage/components/JobDetailPane.tsx` to replace the same-provider location list with a repetition count indicator (e.g., `Repeated Nx`) and deduplicated links exclusively for distinct other providers (`sibling.provider !== detail.provider`).
- [x] 1.2 Add frontend test coverage verifying both same-provider-only duplicates (shows repetition count, no city link spam) and cross-provider duplicates (shows repetition count + one link per distinct other provider).

## 2. Verification

- [x] 2.1 Run `make check` and confirm exit code `0`.
