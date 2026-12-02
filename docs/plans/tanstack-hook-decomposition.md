# Plan: TanStack Query v5 Hook Decomposition & Doc Updates (`docs/plans/tanstack-hook-decomposition.md`)

Decompose page-level aggregator "god hooks" (`useScraperActions.ts`, `useTriageInbox.ts`) into idiomatic TanStack Query v5 patterns (`queryOptions` co-located with consumers, single-purpose `useMutation` hooks in `web/src/api/mutations.ts`, and small single-concern feature hooks), while resolving the pre-existing `fallow` CRAP health failure on `useTriageInbox`.

---

## 1. Architectural Rules to Codify (`web/AGENTS.md` & `docs/PATTERNS.md`)

Update [`web/AGENTS.md`](file:///home/miguelsb/workspace/job-search/web/AGENTS.md) and [`docs/PATTERNS.md`](file:///home/miguelsb/workspace/job-search/docs/PATTERNS.md) to document:

1. **Co-located `queryOptions` Reads:**
   - Components and leaf sections should call `useQuery(someQueries.x())` directly where the data is rendered instead of aggregating unrelated queries in a page-level hook and prop-drilling results.
   - TanStack Query deduplicates identical query keys automatically and scopes re-renders to the subscribing component.
2. **Centralized `useMutation` Hooks with Split Side Effects:**
   - Every `useMutation` hook belongs in [`web/src/api/mutations.ts`](file:///home/miguelsb/workspace/job-search/web/src/api/mutations.ts) (or domain modules like `outreach.ts` / `probe.ts`), never inside `features/*/hooks/*.ts`.
   - **Cache invalidation** (`queryClient.invalidateQueries`) belongs in the hook's `onSuccess`; **UI side effects** (navigation, closing dialogs, updating local signals, custom undo toasts) belong at the `.mutate(vars, { onSuccess, onError })` call site.
3. **Single-Concern Feature Hooks (`src/features/*/hooks/*.ts`):**
   - Keep feature hooks focused and small (`<= 120` lines, within `fallow` CRAP `<= 100` / cyclomatic `<= 15`).
   - Extract pure list/selection/filter transformations into plain `.ts` utility modules (e.g., `triageSelection.ts`) so they are unit-testable and keep React hook complexity low.

---

## 2. Phase 1 — Scraper (`useScraperActions.ts` Decomposition)

1. **Move Mutations to [`web/src/api/mutations.ts`](file:///home/miguelsb/workspace/job-search/web/src/api/mutations.ts):**
   - Export `useTriggerRun()` and `useRejudgeRun()` calling `runsService.triggerRun` / `runsService.rejudgeRun`, invalidating `runKeys.overview()` in `onSuccess` and showing error toasts in `onError`.
   - Keep `startStream` / signal updates in the caller's `.mutate(..., { onSuccess })`.
2. **Co-locate Leaf Queries:**
   - [`LiveLogConsole.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/LiveLogConsole.tsx): subscribe directly to `useQuery(runQueries.logs(historyRunId))` instead of receiving `consoleLogs` and `isHistoryLoading` from `ScraperControlPage`.
   - [`RunControlsCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/RunControlsCard.tsx): subscribe directly to `useQuery(configQueries.get())` instead of receiving `activeConfig` from `ScraperControlPage`.
3. **Slim Down [`useScraperActions.ts`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/hooks/useScraperActions.ts) (or rename to `useScraperControls.ts`):**
   - Retain only run overview + provider selection + `useProxy`/`useLlm` + `useTriggerRun`/`useRejudgeRun`/`useDeleteRun` + `useRunStream` (~80–100 lines).
   - Keep `auditRunId` and `detailsRunId` modal signals local to [`ScraperControlPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/ScraperControlPage.tsx) (still well under the 120-line page orchestrator cap).

---

## 3. Phase 2 — Triage (`useTriageInbox.ts` Decomposition + `fallow` CRAP Fix)

1. **Extract Pure Helpers (`web/src/features/triage/triageSelection.ts`):**
   - Move `mergeProviderOptions`, `buildTriageQueryParams`, `resolveActiveJobId`, `resolveOffsetJobId`, `resolveNeighborJobId`, and `resolveCanLoadMore` out of [`useTriageInbox.ts`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/hooks/useTriageInbox.ts) into `triageSelection.ts`.
   - Add unit tests in `web/src/features/triage/triageSelection.test.ts` (matching `JobSiblingsBar.test.ts`).
2. **Co-locate Detail Query & Split Status Action:**
   - Move `useQuery(jobQueries.detail(selectedId))` into [`JobDetailPane.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/JobDetailPane.tsx) (or a tiny `useTriageDetail` hook) so `TriageInboxPage` and `InboxList` do not re-render on detail fetches.
   - Extract the undo-toast status action helper so [`useTriageInbox.ts`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/hooks/useTriageInbox.ts) drops from 215 lines (CRAP `110.0`) to `< 110` lines and CRAP `< 60`.

---

## 4. Phase 3 — Documentation & Verification

1. Update [`web/AGENTS.md`](file:///home/miguelsb/workspace/job-search/web/AGENTS.md), [`docs/PATTERNS.md`](file:///home/miguelsb/workspace/job-search/docs/PATTERNS.md), and [`docs/ARCHITECTURE.md`](file:///home/miguelsb/workspace/job-search/docs/ARCHITECTURE.md) (if adding `triageSelection.ts`).
2. Run `make check` and verify exit code `0` across all gates (`ruff`, `pyright`, `lint-imports`, `pytest`, `tsc`, `biome`, `eslint`, and `fallow` with 0 health violations).
