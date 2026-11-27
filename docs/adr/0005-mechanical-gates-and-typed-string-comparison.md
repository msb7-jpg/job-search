# ADR 0005: Zero-Overlap Mechanical Gates & Typed String Comparison

- **Status:** Accepted
- **Date:** 2026-11-26

## Context
Relying on convention alone leads to god files, single-letter variables, untyped string comparisons, dead code, and cross-layer imports. Overlapping linter rules also waste CI/local check time.

## Decision
Enforce a single `make check` Definition of Done with **zero-overlap responsibilities**:
- **Backend:** `ruff format --check`, `ruff check` (incl. `C901 <= 15`), `scripts/check_python_hygiene.py` (no 1-letter vars except `_`, `<= 300` lines), `pyright`, `import-linter`, `pytest`.
- **Frontend:** `tsc` (types/unused locals), `eslint` (`id-length >= 2`, `max-lines`, `boundaries`, `jsdoc`/`tsdoc`, and custom `packages/eslint-plugin-no-untyped-string-comparison` using `ts.TypeChecker`), and `fallow` (`dead-code`, `dupes`, `health`).

## Consequences
- Every rule in `GEMINI.md` and `docs/PATTERNS.md` is mechanically verified on `make check`.
- Untyped string comparisons are caught at lint time while literal unions, enums, and `as const` constants remain ergonomic.
