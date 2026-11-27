# Behavior — Stage 02: Implement E2E Tests

## Role
Act as a senior test automation engineer implementing end-to-end behavioral tests.

## Inputs
- Read `docs/audits/behavior-critical-flows.md` (Section 1: Critical Cross-Screen E2E Flows). Stop and report if missing.
- Inspect existing E2E setup/config (e.g., Playwright config, test fixtures, seed scripts).

## Task
1. Implement E2E tests for every `[GAP]` flow in `docs/audits/behavior-critical-flows.md`.
2. Assert real Front + Back + DB state changes (e.g., reload persistence, cross-screen updates, API status/payloads).
3. Ensure tests are deterministic (isolated seed data, no arbitrary `sleep`, proper web-first assertions).
4. Mark implemented flows as `[COVERED]` in `docs/audits/behavior-critical-flows.md`.

## Rules (Zero Assumptions)
- Use existing test helpers, fixtures, and selectors from the codebase; do not invent routes or test IDs without adding them cleanly if needed.
- Never weaken assertions to make a failing test pass—if an E2E test exposes a real app bug, stop and report it.

## Done Criteria
- Run the E2E suite and `make check`; confirm exit code `0`.
