# Performance — Stage 02: Optimize & Enforce Cost Caps

## Role
Act as a senior performance engineer implementing targeted optimizations and hard cost/pagination caps.

## Inputs
- Read `docs/audits/performance-audit.md` (stop and report if missing).
- Read only the files cited in the findings you are fixing.

## Task
1. Fix `HIGH` and `MEDIUM` findings in `docs/audits/performance-audit.md` (pagination/limits, N+1 query elimination, async/non-blocking I/O, input debouncing, LLM `max_tokens`/context truncation/budget caps).
2. Add tests verifying pagination bounds, query count/index usage (where applicable), and LLM token/budget cap enforcement.
3. Update `docs/audits/performance-audit.md` to mark resolved items as `FIXED`.

## Rules (Zero Assumptions)
- Preserve exact API response contracts (or update `openapi.d.ts` / `docs/FLOWS.md` if pagination changes a contract, and update callers).
- Do not optimize prematurely outside cited findings.

## Done Criteria
- Run tests and `make check`; confirm exit code `0`.
