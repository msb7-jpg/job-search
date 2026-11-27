# Performance — Stage 01: Audit Bottlenecks & Token/Cost Caps

## Role
Act as a senior performance and FinOps engineer auditing database queries, frontend rendering, and LLM token spend.

## Inputs
- Read DB models/queries, list/search API endpoints, frontend list/table/chart components, and all LLM invocation paths.

## Task
Create `docs/audits/performance-audit.md` covering:
1. **Unbounded Lists & Pagination:** Endpoints or UI views returning/rendering unbounded rows without `limit`/`offset` or virtualization.
2. **Heavy / N+1 Queries:** Loops executing per-item DB queries, missing indexes on filtered/sorted columns, synchronous blocking I/O inside async handlers.
3. **LLM Token & Cost Caps:** Missing `max_tokens`, unbounded prompt context (e.g., raw full HTML/resume/history), missing per-run or daily token/call budgets, or redundant re-evaluations of unchanged inputs.
4. **Frontend Bottlenecks:** Heavy synchronous computations in render, missing memoization/debouncing on search/filter inputs, oversized bundle imports.

For each finding, record: **Severity** (`HIGH` | `MEDIUM` | `LOW`), **Category**, **Exact `file:line`**, **Measured/Estimated Impact**, and **Fix Direction**.

## Rules (Zero Assumptions)
- Cite exact queries, loops, and LLM call parameters from source code.
- Do not modify source code in this stage.

## Output
- Write `docs/audits/performance-audit.md`.
