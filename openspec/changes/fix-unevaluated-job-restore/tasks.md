# Tasks

## 1. Backend Restore & Inbox Query

- [ ] 1.1 Add nullable `restored_at` column to `ApplicationRow` in `app/db.py` (with idempotent `init_db()` migration for existing SQLite databases) and verify `pytest` DB initialization passes
- [ ] 1.2 Update `update_application_status()` in `app/db.py` to set `restored_at` when transitioning `IGNORED -> NEW`, and update `list_jobs()` so `include_restored` includes manually restored `NEW` jobs alongside `llm_status=APPROVED`
- [ ] 1.3 Expose `include_restored: bool = Query(default=False)` on `GET /api/jobs` in `app/api/routers/jobs.py` and add API/DB tests verifying restore on `evaluation=null`, `PENDING`, and `REJECTED` jobs passes `pytest`

## 2. Frontend Triage Inbox Integration

- [ ] 2.1 Update `jobQueries.list()` and `TriageInboxPage.tsx` (`include_restored: !isViewingIgnored || undefined`) and render a subtle `Pending LLM` / `LLM Rejected` status badge on non-approved `NEW` jobs in `InboxList` / `JobDetailPane`
- [ ] 2.2 Run `make gen-api-types` and `make check` and verify exit code `0`
