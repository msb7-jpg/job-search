# Design

## Context

Currently, `JobRow` in `app/db.py` has no foreign key to `ScrapeRunRow`, and `RejectionAuditPage` queries all rejected/skipped jobs globally from `GET /api/jobs`. Users cannot see which scrape run produced which rejections, cannot delete a run with its rejected/untriaged jobs, and have no way to view or restore jobs marked `IGNORED`.

See `proposal.md` for motivation and scope.

## Goals / Non-Goals

**Goals:**
- Link newly scraped `JobRow` records to their originating `ScrapeRunRow` via `scrape_run_id` (with safe SQLite `ALTER TABLE` migration in `init_db()`).
- Support `DELETE /api/runs/{run_id}` with selective job cleanup (delete rejected and `NEW` untriaged jobs; preserve `SAVED`, `TAILORING`, `READY_TO_APPLY`, `APPLIED`, `INTERVIEWING`, `OFFER` by detaching `scrape_run_id = NULL`).
- Move the Rejection Audit Log from a top-level tab into a run-scoped dialog opened from a `...` actions menu on `ScrapeRunsTable`.
- Add a `New` / `Ignored` status toggle in `TriageInboxPage` with a `Restore` action and clearer Ignore feedback.

**Non-Goals:**
- Re-associating historical jobs created before this migration (legacy rows keep `scrape_run_id = NULL`).
- Adding new npm/Python dependencies (use existing `shadcn` `Dialog` / `Button` / `DataTable`, or install `shadcn` `dropdown-menu` if needed).

## Decisions

1. **Nullable `scrape_run_id` FK with `ON DELETE SET NULL` + explicit repository cleanup**:
   - *Choice*: Add `scrape_run_id: Mapped[int | None] = mapped_column(ForeignKey("scrape_runs.id", ondelete="SET NULL"), nullable=True, index=True)` to `JobRow`, and perform selective deletion in `delete_scrape_run(session, run_id)` before deleting the `ScrapeRunRow`.
   - *Rationale*: `ON DELETE SET NULL` prevents accidental cascade loss of `SAVED`/`APPLIED` jobs at the DB level while `delete_scrape_run()` explicitly deletes only rejected (`llm_status in ("REJECTED", "SKIPPED")`) or `NEW` untriaged jobs linked to that `run_id`.
   - *Alternative*: `ON DELETE CASCADE` on `jobs.scrape_run_id` — rejected because it would destroy saved/applied jobs.

2. **Schema migration in `init_db()`**:
   - *Choice*: Follow the existing `PRAGMA table_info(jobs)` + `ALTER TABLE jobs ADD COLUMN scrape_run_id INTEGER REFERENCES scrape_runs(id) ON DELETE SET NULL` pattern already used for `scrape_runs.logs_text` in `app/db.py`.

3. **Run-scoped Audit Log Dialog inside `web/src/features/scraper/`**:
   - *Choice*: Remove `APP_TAB.REJECTIONS` from `App.tsx` and `constants.ts`. Move/reuse `buildRejectionColumns` in `web/src/features/scraper/components/RunAuditLogDialog.tsx`, opened from a `...` menu in `ScrapeRunsTable.tsx` (using `lucide-react` `MoreHorizontal` + shadcn `DropdownMenu` or a compact popover menu).
   - *Rationale*: Keeps `ScrapeRunsTable.tsx` under 200 lines and `ScraperControlPage.tsx` under 120 lines.

4. **Ignored Jobs Toggle in `TriageInboxPage`**:
   - *Choice*: Add a `statusFilter` signal (`'NEW' | 'IGNORED'`) in `TriageInboxPage` / `TriageToolbar`. When viewing `IGNORED`, omit `llm_status: 'APPROVED'` or keep `APPROVED`? Keep `llm_status: LLM_STATUS.APPROVED` (or omit `llm_status` so any ignored job is visible) and show a **Restore** (`NEW`) action in `JobDetailPane` instead of **Ignore**.
   - *Rationale*: Users only ignore jobs from the inbox (or blacklist), so showing all `IGNORED` jobs with a 1-click **Restore to New** / **Save** lets them recover any mistake.

## Risks / Trade-offs

- **SQLite `ALTER TABLE` on existing DB**: `ADD COLUMN` with `REFERENCES` works in SQLite 3.x when `nullable=True` and no `NOT NULL` default is violated → Verify with a migration test in `tests/test_db.py` on a pre-existing DB without `scrape_run_id`.
- **`app/db.py` line count**: `app/db.py` is currently 555 lines (a legacy exception in `check_python_hygiene.py`). Keep additions minimal and clean, or extract run-deletion helpers if appropriate.
