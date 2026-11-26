# Design

## Context

`get_job_detail()` in `app/db.py` returns all `JobRow` records sharing `canonical_key` (`id != row.id`). Currently `JobDetailPane.tsx` renders `getUniqueSiblings(detail)` which deduplicates by `(provider, location)` and prints every location as a link (e.g., 8+ cities on `FullStack`).

## Goals / Non-Goals

**Goals:**
- Show how many times the canonical job repeated across postings/locations (e.g., `Repeated 8x`).
- Show clickable links only for **distinct other providers** (`sibling.provider !== detail.provider`).

**Non-Goals:**
- Changing the backend `canonical_key` grouping or `JobDetailSchema.siblings` contract (all required data is already present in `detail.siblings`).

## Decisions

1. **Pure frontend aggregation in `JobDetailPane.tsx`**:
   - *Choice*: Compute `totalOccurrences = 1 + detail.siblings.length` (or `detail.siblings.length` repeated) and `otherProviders` by filtering `detail.siblings` where `sibling.provider !== detail.provider` and deduplicating by `sibling.provider`.
   - *Rationale*: Zero backend/OpenAPI changes required, keeps `detail.siblings` intact for any future use, and stays well within `JobDetailPane.tsx`'s 200-line limit.
   - *UI Presentation*:
     - When `detail.siblings.length > 0`, render a compact bar: `Repeated {1 + detail.siblings.length}x` (or `{detail.siblings.length} duplicate posting(s)`) badge/label, and if `otherProviders.length > 0`, render `Also on:` followed by one link per distinct provider (`LinkedIn`, `Workday`, etc.).

## Risks / Trade-offs

- **Multiple locations on another provider**: Deduplicating `otherProviders` by `provider` picks the first (most recently seen, since backend orders by `desc(JobRow.last_seen_at)`) URL for that provider, which is the cleanest UX.
