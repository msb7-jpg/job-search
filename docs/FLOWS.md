# Core Feature Flows (`job-search`)

Step-by-step runtime flows across UI, API, pipeline, and SQLite.

---

## 1. Scrape Run & Live SSE Log Streaming

1. User opens **Scraper** tab (`ScraperControlPage.tsx`), reviews the read-only active search config summary (with an **Edit in Settings** shortcut), selects active providers (BR/general boards, open remote boards, and JSON ATSs enabled in `Settings`, excluding `Remotive` which is disabled by default) and proxy/LLM toggles, and clicks **Run Scrape Now**.
2. Frontend calls `POST /api/runs/trigger` → `BackgroundRunManager.start_run(kind="scrape")` creates a `ScrapeRunRow` (`status="RUNNING"`) and returns `run_id` (or `409` if another run is active).
3. Frontend opens `EventSource` to `GET /api/runs/{run_id}/stream`.
4. `run_pipeline()` loads already-evaluated job keys (`KnownEvaluatedJobs`) from SQLite into `ProviderContext`, executes active providers concurrently via `ThreadPoolExecutor` (skipping HTTP `enrich_job()` for already-evaluated jobs), normalizes HTML to `description_md`, deduplicates by `url_hash`, `(provider, external_id)`, and intra-provider `(provider, canonical_key)`, upserts into SQLite (`UpsertResult`), runs Layer 1 pre-filter, and runs Layer 2 concurrent LLM judge only on newly inserted or pending/unevaluated jobs.
5. Backend log handler pushes each log line to the SSE queue and `ScrapeRunRow.logs_text` in real time.
6. On completion, `ScrapeRunRow` updates totals (`total_fetched`, `total_new` strictly counting newly inserted jobs, `total_approved`, `total_rejected`), `config_snapshot_json`, and `status="COMPLETED"` (or `"FAILED"`), and persists per-provider/query/board telemetry to `scrape_query_stats`. Frontend invalidates `runKeys` and `jobKeys`.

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

## 4. Run-Scoped Audit Log, Parameters & Rescue / Blacklist

1. In **Scraper**, user opens a `ScrapeRunRow`'s `...` menu → **View Parameters & Queries** (`RunDetailsDialog`, calling `GET /api/runs/{run_id}/details`) to inspect the run's configuration snapshot, per-provider outcome counts, and executed queries/boards (`Found`, `Location`, `Status`), or **View Rejections Log** (`RunAuditLogDialog`).
2. `RunAuditLogDialog` queries rejected jobs scoped to `scrape_run_id` and displays Layer 1 / Layer 2 discard reasons.
3. User can **Rescue** a false-negative job (`PATCH /api/jobs/{id}/status` → `SAVED`) or **Blacklist** its company (after confirmation, `POST /api/config/blacklist`), persisting to `search_config.json`.
4. User can also **Delete Run** (`DELETE /api/runs/{run_id}`), which removes rejected/`NEW` jobs from that run while preserving active workflow applications.

---

## 5. AI CV Tailoring Studio & PDF Preview

1. User clicks **Tailor** on any job → `studioJobIdSignal` opens `ReviewStudioModal.tsx`.
2. User optionally enters **Extra Instructions** (e.g., emphasizing a stack or adding a real experience to an existing role) and clicks **Generate Tailored Resume** → `POST /api/jobs/{id}/tailor/stream` (SSE via `readSseStream()`, tracked per-job in the global `tailorSessionStore.ts` Preact Signal so closing and reopening the modal mid-tailoring preserves live `TailoringProgressView` progress and notifies via toast if it finishes while closed):
   - Streams real-time backend `stage` events (`reading_profile`, `analyzing_jd`, `matching_sections`, `rewriting_diff`, `rendering_pdf`) to `TailoringProgressView.tsx`.
   - Loads `MasterProfile` (emits `error` event if empty).
   - LLM generates constrained `TailoredDiff` (PT or EN matching JD, including optional cross-language `localized_roles`, `localized_education`, `localized_languages`, and `added_bullets` when `custom_instructions` is provided) + `jd_rubric` (with semantic `skill_alignments`, `responsibilities`, `qualifications`, and `readability_checks`).
   - Deterministic post-processing (`app/tailor/postprocess.py`) normalizes technical terms and reconciles `selected_skill_groups` against technologies evidenced in selected bullets; `verify_tailored_diff()` checks `bullet_id` validity, flags unprompted `added_bullets`, and flags invented numbers/metrics (normalizing PT/EN thousand separators); `compute_ats_breakdown()` deterministically computes all 5 section scores and `delta` values from the verified rubric and `page_count`.
   - `render_tailored_resume_pdf()` preserves `selected_bullet_ids` relevance ordering, merges `added_bullets` into their target entries, applies full PT/EN localization (`app/tailor/localization.py`) to dates, locations, roles, education, and languages, renders the selected template from `template_registry.py` (defaulting to **Jake's Resume** `jakes.html.j2` or the user's configured `default_resume_template`, with `resume_page_size` `a4`/`letter`) via Headless Chromium, and checks `page_count <= 2`.
   - Persists `TailoredResumeRow` (including `template_id`) in SQLite, promotes `SAVED` applications to `TAILORING` (leaving `NEW` inbox jobs in `NEW` until triaged or marked `Ready to Apply`), and emits `complete`.
3. Review Studio displays baseline vs. tailored ATS scores (with missing keywords folded into `Skills Alignment` and an inline **Job Description** tab in the sidebar), word-level before/after diffs for **Headline**, **Tailored Summary**, and bullets grouped by **Experience → Academic → Project** with sticky entry headers (category badge + icon, company/project title, role subtitle, bullet count) and compact `#N` cards showing concise rewrite justifications (without redundant `+keyword`, `Modified`, or `Unchanged` pills, plus an **Added via instruction** badge and one-click **Save to Profile** calling `POST /api/profile/bullets` for instruction-added bullets), verification warnings, and an inline PDF preview (`GET /api/jobs/{id}/resume.pdf`) with a **Resume template** selector (`GET /api/tailor/templates`).
4. User can edit summary/bullets/cover letter (`PATCH /api/jobs/{id}/tailor`), which re-verifies and re-renders the PDF, or switch templates in the PDF preview toolbar to re-render immediately without calling the LLM. Unrendered edits display a `PDF outdated` indicator, prompt confirmation before `Regenerate` or closing, and auto-save before marking `Ready to Apply`.

---

## 6. Application Tracker & Recruiter Outreach

1. User opens **Tracker** (`ApplicationTrackerPage.tsx`) in **Kanban** (`@dnd-kit`) or **Table** (`DataTable`) mode, with shared role/company search, a **PDF** badge on jobs with generated resumes (`has_tailored_resume`), and an optional **Show Rejected** toggle.
2. Dragging a card (onto a column or another card in that column) or selecting a new status calls `PATCH /api/jobs/{id}/status` across `SAVED` → `TAILORING` → `READY_TO_APPLY` → `APPLIED` → `INTERVIEWING` → `OFFER` / `REJECTED`; `NotesModal` supports `Ctrl/Cmd+Enter` to save and prompts before discarding unsaved edits.
3. Inside a job's outreach modal, user enters the recruiter's LinkedIn profile URL (`/in/...`, required to enable AI drafting, showing a live `Greeting: <FirstName>` preview), optionally adds pre-generation **Instructions for AI** (or picks a quick preset such as `Applied · 15m chat` or `2-day follow-up`), toggles connection status (`PATCH /api/jobs/{id}/recruiter`), and switches between **Connection (≤300)** (compact LinkedIn connection request note strictly capped at 300 chars, saved to `outreach_connection_md`) and **Direct Message** (interview-oriented outreach saved to `outreach_dm_md`) via `POST /api/jobs/{id}/outreach-dm`; `Cancel` discards unsaved changes and reverts any modal-drafted messages.

---

## 7. Profile Studio & Dynamic Search Config

1. **Profile (`ProfileStudioPage.tsx`):** User edits `MasterProfile` (identity including `phone` & `portfolio_url`, summary, skill groups, languages, full education details, Q&A vault, work experiences, academic experiences, and technical projects, enforced by Pydantic `max_length` schema bounds) via `PUT /api/profile` or uploads/pastes a resume (`POST /api/profile/parse/stream`, streaming `extracting_text`, `structuring_profile`, and `validating_result` SSE stages, extracting PDF `/Annots` hyperlinks alongside text, and rejecting PDFs exceeding **2 pages**) for `parse_resume_with_llm()` to extract structured experiences, academic experiences, projects, skills, and suggested search queries (preserving existing `qa_vault` entries and inspected in a preview modal before syncing to Settings).
2. **Settings (`SettingsPage.tsx`):** Unified two-pane container with a 5-section vertical sidebar (`Filters & Blacklist`, `Search Queries`, `Skills & Aliases`, `Scoring Rules`, `Resume & PDF`, synced to `?section=` in the URL) and per-section unsaved indicators. User edits filter thresholds & `blacklisted_companies`, queries (`queries_jobs`, `queries_ats`, `termos_cargo_inhire`), `primary_skill` & `skills_map`, `regras_pontuacao` (`ScoringRule[]`), and `default_resume_template` & `resume_page_size` (`a4`/`letter`), with global **Discard** and **Save Settings** (`PUT /api/config`), persisted to `app/data/search_config.json`.
   - **Structured Search Queries (`SearchQueriesSection.tsx`, `QueryGroupCard.tsx`, `QueryRowItem.tsx`):** Each query group renders structured rows with an inline add input (`Enter` or **+ Add**, case-insensitive duplicate prevention), a cropped query label with a hover tooltip showing the full string, **double-click** inline editing (with toast confirmation on update), a historical yield badge (`~N/run` or `—`, fetched from `GET /api/config/query-stats` backed by `scrape_query_stats`, with a hover tooltip showing total jobs and run count), and a `...` row menu (**Test query**, **Delete** with `ConfirmDialog` and toast confirmation + **Undo**).
   - **Query Probe (`QueryProbeDialog.tsx`):** From **Search Queries** (either the header **Test Query** button or a row's `...` -> **Test query**, which pre-fills target and query), opens a dry-run modal with a rate-limit/IP-block warning and a `10s` per-target cooldown (`POST /api/config/probe-query`) that fetches page 1 only (`jobs`, `ats`, `inhire`) without SQLite or LLM writes, previews up to 5 postings, and lets the user click **Add to list** to append to the draft.

---

## 8. Manual Job Clipping (Chrome Extension)

1. User clicks the **Job Search Clipper** Manifest V3 extension icon (`extension/dist/`, built via `make build-ext`).
2. **LinkedIn Jobs Auto-Detection & Rich HTML Capture:** If the active tab is a LinkedIn Jobs page (`/jobs/view/<id>`, `/jobs/search/?currentJobId=<id>`, `/jobs/search-results/?(c)currentJobId=<id>`, or `/jobs/collections/...`), `popup.js` canonicalizes the URL to `https://www.linkedin.com/jobs/view/<id>/` and runs `extractLinkedInJobFromPage()` via `chrome.scripting.executeScript` to pre-fill the job text and capture the underlying `raw_html` (locking the textarea as `readOnly` with an **HTML locked** badge and an **Edit manually** unlock button). On any other webpage, the active tab URL is pre-filled and pasting into the textarea also captures `clipboardData.getData('text/html')` automatically.
3. Clicking **Clip to Inbox** sends `POST /api/jobs/clip` (`{ url, raw_text, raw_html }`) to the local FastAPI daemon (`http://127.0.0.1:8000`).
4. Backend calls `parse_clipped_job_with_llm()` (`app/llm/job_clipper.py`, failing closed with HTTP `502` if the LLM is unavailable or returns invalid JSON), converts `raw_html` deterministically with `html_to_markdown()` (`app/shared/html_formatter.py`, matching scraped jobs) when present, computes Layer 1 skill matching (`avaliar_compatibilidade()`), and upserts the job via `upsert_clipped_job()` (`app/db/clip_repo.py`) with `provider="ChromeClipper"`, deterministic `url_hash` (synthesizing `clip://<sha256>` when `url` is omitted), `ApplicationRow(status="NEW")`, and `JobEvaluationRow(llm_status="APPROVED")` so it appears immediately in the Command Center **Inbox**.
