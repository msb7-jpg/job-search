# Architecture Decision Records (ADRs)

Index of major architectural and tooling decisions for `job-search`. Each milestone lives in `docs/adr/`.

| ADR | Title | Status |
| --- | --- | --- |
| [0001](adr/0001-local-first-monolith-over-distributed-planes.md) | Local-First Monolith over Distributed Planes | Accepted |
| [0002](adr/0002-deterministic-two-key-dedup-and-fail-closed-llm.md) | Deterministic Two-Key Deduplication & Fail-Closed LLM Judge | Accepted |
| [0003](adr/0003-constrained-diff-tailoring-and-chromium-pdf.md) | Constrained Diff-Based Tailoring & Headless Chromium PDF | Accepted |
| [0004](adr/0004-react-signals-tanstack-and-bun-frontend.md) | React 19 + Preact Signals + TanStack + shadcn/ui + Bun | Accepted |
| [0005](adr/0005-mechanical-gates-and-typed-string-comparison.md) | Zero-Overlap Mechanical Gates & Typed String Comparison | Accepted |
| [0006](adr/0006-layered-modular-monolith-and-strict-ast-gates.md) | Layered Modular Monolith & Strict AST Quality Gates | Accepted |

---

## Creating a New ADR

1. Create `docs/adr/<NNNN>-<kebab-case-title>.md` using the next sequential 4-digit number.
2. Keep it concise: **Context**, **Decision**, **Consequences** (and **Alternatives Rejected** if relevant).
3. Add a row to the index table above in the same commit.
