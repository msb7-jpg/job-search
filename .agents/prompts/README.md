# Validation Prompts (Goldfish-Elephant Pipeline)

Each folder maps to a validation layer from `validators.md`, numbered in recommended execution order. Each numbered file inside a folder is a **single-stage prompt** designed to be run in a **fresh, isolated agent session** ("Goldfish": clean context) that reads and writes **persistent markdown artifacts** ("Elephant": externalized memory).

## How to Run

1. Open a **new agent session** for each numbered file (`01-*.md`, then `02-*.md`, etc.).
2. Paste the prompt (or reference `@.agents/prompts/<layer>/<stage>.md`).
3. Verify the generated artifact in `docs/audits/` before starting the next stage.
4. Never skip stages or merge audit + implementation into one session unless explicitly intended.

## Layers

| Folder | Layer | Artifact(s) Produced |
| :--- | :--- | :--- |
| `01-rules-and-state/` | 1. Rules & State | `docs/audits/rules-reality-map.md`, `docs/audits/rules-semantic-bugs.md` |
| `02-behavior/` | 2. Behavior (E2E + AI Evals) | `docs/audits/behavior-critical-flows.md`, E2E & Eval suites |
| `03-ui-layout/` | 3. UI & Layout | `docs/audits/ui-layout-audit.md`, Layout/Snapshot tests |
| `04-ux-product/` | 4. UX & Product | `docs/audits/ux-screen-audit.md`, `docs/audits/ux-action-plan.md` |
| `05-security/` | 5. Security & Auth | `docs/audits/security-audit.md`, Security fixes & tests |
| `06-resilience/` | 6. Resilience | `docs/audits/resilience-audit.md`, Resilience fixes & tests |
| `07-performance/` | 7. Performance & Scale | `docs/audits/performance-audit.md`, Optimizations & caps |
| `08-observability/` | 8. Observability | `docs/audits/observability-audit.md`, Logging & telemetry |
