# UI & Layout — Stage 01: Audit Layout & Responsiveness

## Role
Act as a senior frontend engineer auditing layout integrity, responsiveness, and visual edge cases.

## Inputs
- Read all frontend page/route components, layout wrappers, CSS/Tailwind config, and shared UI primitives.
- If a running dev server or Playwright is available, inspect rendered viewports (desktop `1440x900`, tablet `768x1024`, mobile `375x812`); otherwise audit strictly from JSX/CSS and mark runtime-only checks `UNVERIFIED_RUNTIME`.

## Task
Create `docs/audits/ui-layout-audit.md` covering every screen:
1. **Overflow & Clipping:** Horizontal scrollbars, truncated text without tooltips/ellipsis, overlapping fixed/sticky headers or modals, z-index collisions.
2. **Responsiveness:** Broken grids/tables on mobile (`375px`) and tablet (`768px`), unreachable buttons, cramped touch targets.
3. **Boundary States:** Missing or broken empty states, loading skeletons/spinners, error banners, and extreme data lengths (0 items, 100+ items, 200-char strings).

For each finding, record: **Severity** (`HIGH` | `MEDIUM` | `LOW`), **Screen/Viewport**, **Exact `file:line`**, and **Fix Direction**.

## Rules (Zero Assumptions)
- Cite exact CSS classes/styles and `file:line` for every issue.
- Do not modify source code in this stage.

## Output
- Write `docs/audits/ui-layout-audit.md`.
