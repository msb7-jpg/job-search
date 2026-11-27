# ADR 0004: React 19 + Preact Signals + TanStack + shadcn/ui + Bun

- **Status:** Accepted
- **Date:** 2026-11-25

## Context
The Command Center UI needs fast split-pane triage, Kanban drag-and-drop, sortable audit tables, live SSE log streaming, and strict TypeScript/bundle hygiene without Redux boilerplate.

## Decision
- **Bun** as the sole frontend package manager and task runner.
- **TanStack Query v5** (`queryOptions` + key factories) for server state, paired with `openapi-typescript` (`make gen-api-types`) for zero-drift API types.
- **Preact Signals (`useSignal` / `useComputed` + `@preact/signals-react-transform`)** for reactive UI state, banning `useState`/`useMemo`/`useCallback` in UI components and restricting `useEffect`/`useRef` to `hooks/*.ts`.
- **shadcn/ui** (Radix UI + Tailwind v4) + **TanStack Table v8** + **`@dnd-kit`** + **`@reactuses/core`**.
- **Feature-folder + pure orchestrator** layout (`*Page.tsx` `<= 120` lines, `components/*.tsx` `<= 200` lines).

## Consequences
- Minimal boilerplate, fine-grained reactivity, and strict mechanical enforcement of component size and API type safety.
