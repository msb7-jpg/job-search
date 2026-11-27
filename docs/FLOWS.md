# Core Feature Flows (`job-search`)

Step-by-step runtime flows across UI, API, pipeline, and SQLite.

---

## 1. Scrape Run & Live SSE Log Streaming

1. User opens **Scraper** tab (`ScraperControlPage.tsx`), reviews the read-only active search config summary (with an **Edit in Settings** shortcut), selects providers (`linkedin`, `gupy`, `inhire`, `ciandt`, `fullstack`) and proxy/LLM toggles, and clicks **Run Scrape Now**.
2. Frontend calls `POST /api/runs/trigger` → `BackgroundRunManager.start_run(kind="scrape")` creates a `ScrapeRunRow` (`status="RUNNING"`) and returns `run_id` (or `409` if another run is active).
3. Frontend opens `EventSource` to `GET /api/runs/{run_id}/stream`.
4. `run_pipeline()` executes active providers concurrently via `ThreadPoolExecutor`, normalizes HTML to `description_md`, computes `url_hash` and `canonical_key`, upserts into SQLite, runs Layer 1 pre-filter, and runs Layer 2 concurrent LLM judge.
5. Backend log handler pushes each log line to the SSE queue and `ScrapeRunRow.logs_text` in real time.
6. On completion, `ScrapeRunRow` updates totals (`total_fetched`, `total_new`, `total_approved`, `total_rejected`) and `status="COMPLETED"` (or `"FAILED"`). Frontend invalidates `runKeys` and `jobKeys`.

---

## 2. Rejudge Pending LLM Jobs

1. If the LLM server was offline during a scrape, surviving jobs are persisted with `llm_status="PENDING"`.
2. `App.tsx` displays a pending count badge on the **Scraper** tab (`pending_llm_count > 0`).
3. User clicks **Rejudge Pending** (`POST /api/runs/rejudge`) or runs `make rejudge`.
4. `rejudge_pending_jobs()` queries `PENDING` rows from SQLite, runs Layer 2 LLM evaluation without re-scraping, and streams progress via SSE.

---

## 3. Triage Inbox (Review, Save, Ignore / Restore)

1. User opens **Inbox** (`TriageInboxPage.tsx`), which queries `GET /api/jobs?status=NEW` (or `IGNORED` when toggled).
2. Split-pane view shows compact job cards on the left and `FormattedDescription` + LLM reasoning + matched/missing skills + duplicate provider summary on the right.
3. User triages via buttons or keyboard shortcuts (`J`/`K` navigate, `S` Save, `T` Tailor, `X` Ignore, `O` Open URL).
4. Actions call `PATCH /api/jobs/{id}/status`, updating `ApplicationRow.status`, invalidating `jobKeys`, and offering a toast **Undo** action for `Save`/`Ignore`; **Blacklist** requires confirmation before calling `POST /api/config/blacklist`.

---

## 4. Run-Scoped Audit Log & Rescue / Blacklist

1. In **Scraper**, user clicks **Audit** directly on a `ScrapeRunRow` (or opens its `...` menu → **View Audit Log**).
2. `RunAuditLogDialog` queries rejected jobs scoped to `scrape_run_id` and displays Layer 1 / Layer 2 discard reasons.
3. User can **Rescue** a false-negative job (`PATCH /api/jobs/{id}/status` → `SAVED`) or **Blacklist** its company (after confirmation, `POST /api/config/blacklist`), persisting to `search_config.json`.
4. User can also **Delete Run** (`DELETE /api/runs/{run_id}`), which removes rejected/`NEW` jobs from that run while preserving active workflow applications.

---

## 5. AI CV Tailoring Studio & PDF Preview

1. User clicks **Tailor** on any job → `studioJobIdSignal` opens `ReviewStudioModal.tsx`.
2. User clicks **Generate Tailored Resume** → `POST /api/jobs/{id}/tailor`:
   - Loads `MasterProfile` (returns `400` + error toast if empty).
   - LLM generates constrained `TailoredDiff` (PT or EN matching JD) + `jd_rubric`.
   - `verify_tailored_diff()` checks `bullet_id` validity and flags invented numbers/metrics.
   - `render_tailored_resume_pdf()` renders `resume.html.j2` via Headless Chromium and checks `page_count <= 2`.
   - Persists `TailoredResumeRow` in SQLite and promotes `SAVED` applications to `TAILORING` (leaving `NEW` inbox jobs in `NEW` until triaged or marked `Ready to Apply`).
3. Review Studio displays baseline vs. tailored ATS scores (with an inline **Job Description** tab in the sidebar), readable role-based before/after bullet diffs, verification warnings, and an inline PDF preview (`GET /api/jobs/{id}/resume.pdf`).
4. User can edit summary/bullets/cover letter (`PATCH /api/jobs/{id}/tailor`), which re-verifies and re-renders the PDF. Unrendered edits display a `PDF outdated` indicator, prompt confirmation before `Regenerate` or closing, and auto-save before marking `Ready to Apply`.

---

## 6. Application Tracker & Recruiter Outreach

1. User opens **Tracker** (`ApplicationTrackerPage.tsx`) in **Kanban** (`@dnd-kit`) or **Table** (`DataTable`) mode, with shared role/company search, a **PDF** badge on jobs with generated resumes (`has_tailored_resume`), and an optional **Show Rejected** toggle.
2. Dragging a card (onto a column or another card in that column) or selecting a new status calls `PATCH /api/jobs/{id}/status` across `SAVED` → `TAILORING` → `READY_TO_APPLY` → `APPLIED` → `INTERVIEWING` → `OFFER` / `REJECTED`; `NotesModal` supports `Ctrl/Cmd+Enter` to save and prompts before discarding unsaved edits.
3. Inside a job's outreach modal, user edits recruiter LinkedIn URL / connection status (`PATCH /api/jobs/{id}/recruiter`) and drafts a tailored LinkedIn DM (`POST /api/jobs/{id}/outreach-dm`); `Cancel` discards unsaved changes and reverts any modal-drafted DM.

---

## 7. Profile Studio & Dynamic Search Config

1. **Profile (`ProfileStudioPage.tsx`):** User edits `MasterProfile` (identity, summary, skill groups, languages, education, Q&A vault, and experience bullets) via `PUT /api/profile` or uploads/pastes a resume (`POST /api/profile/parse`) for `parse_resume_with_llm()` to extract structured experiences, bullets, skills, and suggested search queries (inspected in a preview modal before syncing to Settings).
2. **Settings (`SettingsPage.tsx`):** User edits queries, `primary_skill`, `termos_cargo_inhire`, structured `skills_map`, `regras_pontuacao` (`ScoringRule[]`), filter thresholds, and `blacklisted_companies` (`PUT /api/config`), persisted to `app/data/search_config.json`.
