# Proposal

## Why

When a user clicks **Restore** on an `IGNORED` job that has not been approved by the LLM (e.g., `llm_status` is `PENDING`, `REJECTED`, or `evaluation` is `null`), `PATCH /api/jobs/{job_id}/status` updates `ApplicationRow.status` to `NEW`, removing it from the `Ignored` tab. However, `TriageInboxPage` filters the `New` tab by `llm_status=APPROVED`, causing the restored job to disappear from `Ignored` without appearing in `New`—making restore appear completely broken.

## What Changes

- Ensure restoring an `IGNORED` job back to `NEW` works reliably even when the job has no LLM evaluation or has `llm_status` equal to `PENDING` or `REJECTED`.
- Update the Triage `New` inbox query/filtering contract so manually restored `NEW` jobs remain visible in the `New` inbox (with a clear badge/indicator if `llm_status` is `PENDING` or `REJECTED`) rather than vanishing silently.
- Add regression tests covering restore behavior for unevaluated (`evaluation=null`), `PENDING`, and `REJECTED` jobs.

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `dashboard-api`: Support querying/returning manually restored `NEW` jobs alongside `APPROVED` jobs in the inbox listing.
- `dashboard-ui`: Display restored unevaluated/non-approved `NEW` jobs in the Triage `New` tab with appropriate LLM status context and working Restore action.

## Impact

- `app/db.py` (`list_jobs`, `update_application_status`)
- `app/api/routers/jobs.py`
- `web/src/features/triage/TriageInboxPage.tsx` and `web/src/features/triage/components/`
- `tests/` (API & DB tests for job restore)
