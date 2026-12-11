# Business Rules (`job-search`)

Canonical source of domain invariants and system behavior.

---

## 1. Scraping & Deduplication

- **Multi-Provider Concurrency:** Active providers (BR/general: `linkedin`, `gupy`, `inhire`, `ciandt` via Lever JSON, `fullstack`; Phase 1 open remote boards: `himalayas` via `/jobs/api/search`, `get on board` with company expansion, `hn hiring`, `remoteok`, `jobicy`, `arbeitnow`, `wwr`, plus `remotive` disabled by default; Phase 2 JSON ATSs driven by `ats_tenants.json`: `greenhouse`, `lever`, `ashby`, `workable`, `recruitee`, `rippling`) implement `JobProviderStrategy`, register in `ProviderRegistry`, and run concurrently via `ThreadPoolExecutor`. ATS title-term filtering enforces word-boundary matching (`matches_title_terms`), and `Ashby` prioritizes `workplaceType` (`hybrid`/`onsite`) over `isRemote`.
- **Per-Run Parameter Snapshot & Query Telemetry:** Every `run_pipeline()` persists `ScrapeRunRow.config_snapshot_json` (active filters, toggles, and configured query lists) and per-query/board `ScrapeQueryStatRow` records (`target`, `provider`, `query_text`, `location`, `jobs_found`, `status`). Settings query-yield badges (`GET /api/config/query-stats`) aggregate distinct runs across `("jobs", "ats", "inhire")`.
- **HTML Structure Preservation:** Scraped job descriptions containing `<p>`, `<br>`, `<ul>`/`<li>`, or headings must preserve Markdown structure in `description_md`.
- **Multi-Key Deterministic Deduplication (`app/db.py`):**
  - `url_hash` (**UNIQUE**, 16-char `sha256` of normalized URL with `utm_*`, `trk`, `refid`, `trackingid` stripped and regional `*.linkedin.com` hosts normalized to `www.linkedin.com`): prevents duplicate rows for the same posting URL.
  - `(provider, external_id)` (**indexed**): prevents duplicate rows when a provider changes URL format or slug (e.g., FullStack `?jobId=` → `/jobs/`, LinkedIn/InHire title slugs).
  - `canonical_key` (**indexed, non-unique**, 16-char `sha256` of `company|title|work_model`):
    - **Intra-provider:** deduplicates reposts/multi-city duplicates within the same provider (`(provider, canonical_key)`).
    - **Cross-provider:** preserves separate rows for the same role across different providers (e.g., LinkedIn + Gupy) so each direct ATS URL remains accessible as a sibling.
- **Pre-Enrichment Skip & Re-Scrape Upsert:**
  - Before running providers, `run_pipeline()` loads `KnownEvaluatedJobs` from SQLite (`APPROVED`, `REJECTED`, `SKIPPED`) into `ProviderContext`; `JobProviderStrategy.fetch_jobs()` skips HTTP `enrich_job()` for already-evaluated jobs while keeping them in the batch to refresh `last_seen_at`.
  - `upsert_scraped_jobs()` returns an `UpsertResult` separating `newly_inserted`, `requeued_existing` (pre-existing `PENDING` or unevaluated rows, ensuring an `ApplicationRow(status="NEW")` exists), and `already_evaluated`. `ScrapeRunRow.total_new` strictly counts `newly_inserted` rows.

---

## 2. Two-Layer Job Evaluation

- **Dynamic Configuration (`UserSearchConfig`):** Queries, `skills_map`, `regras_pontuacao`, filter thresholds, and `blacklisted_companies` are loaded from `app/data/search_config.json` — never hardcoded.
- **Layer 1 Pre-Filter (`app/shared/classifiers.py`):**
  - Rejects jobs matching `blacklisted_companies`, AI-training-only filters, restricted locations (including US/EU/UK-only remote clauses in descriptions), or mismatched seniority/remote rules, recording `discard_layer` and `discard_reason`.
  - Computes deterministic `layer1_score`, `matched_skills`, and `missing_skills`.
- **Layer 2 Fail-Closed LLM Judge (`app/matchers/llm_matcher.py`):**
  - Evaluates Layer 1 survivors concurrently (`ThreadPoolExecutor`).
  - **Fail-Closed Rule:** If the LLM endpoint is unreachable, times out, or returns invalid JSON, `LlmEvaluation` defaults to `llm_approved=False` and persists `llm_status="PENDING"` (never fake-approves).
  - `rejudge` (`make rejudge` or `POST /api/runs/rejudge`) queries only `PENDING` rows without re-running scrapers.

---

## 3. Application Workflow & Status Machine

- **Valid Application Statuses (`VALID_APPLICATION_STATUSES` in `app/db.py`):**
  - `NEW`, `SAVED`, `TAILORING`, `READY_TO_APPLY`, `APPLIED`, `INTERVIEWING`, `OFFER`, `REJECTED`, `IGNORED`.
- **Active Workflow Statuses (`ACTIVE_WORKFLOW_STATUSES`):**
  - `SAVED`, `TAILORING`, `READY_TO_APPLY`, `APPLIED`, `INTERVIEWING`, `OFFER`.
- **Restore & Rescue:**
  - `IGNORED` jobs can be inspected in the Inbox `Ignored` tab and restored to `NEW`.
  - Layer 1 / Layer 2 rejected jobs in the Run Audit Log can be rescued to `SAVED` or have their company added to `blacklisted_companies`.

---

## 4. Scrape Run Concurrency & Deletion

- **Single Active Background Run:** `BackgroundRunManager` allows only one active `scrape` or `rejudge` run at a time; concurrent triggers return HTTP `409`.
- **Run Deletion (`DELETE /api/runs/{run_id}`):**
  - Returns HTTP `409` if `ScrapeRunRow.status == "RUNNING"`.
  - Returns HTTP `404` if the run does not exist.
  - **Selective Cleanup:** Deletes jobs linked to `run_id` that are NOT in `ACTIVE_WORKFLOW_STATUSES` and are either `REJECTED`/`SKIPPED` or untriaged (`None`/`NEW`). Jobs in active workflow statuses are preserved with `scrape_run_id = NULL`.

---

## 5. AI CV Tailoring & Anti-Hallucination

- **Master Profile Requirement (`app/data/master_profile.json`):**
  - Candidate identity, immutable job titles/dates, `experiences`, `academic_experiences`, `projects`, `skills`, `education`, and `qa_vault` live in `MasterProfile`.
  - Calling `POST /api/jobs/{job_id}/tailor` with an empty `MasterProfile` (no identity/experiences) MUST fail with HTTP `400`.
- **Constrained `TailoredDiff`:**
  - The LLM never writes a full resume; it only returns `TailoredDiff` (seniority-free `headline`, summary, selected skill groups, `selected_bullet_ids`, justified `bullet_rewrites`, optional `added_bullets` only when `custom_instructions` is provided, optional cross-language `localized_roles`/`localized_education`/`localized_languages`, `jd_rubric`, and `missing_keywords_honest_note`).
  - **Headline Seniority-Free Rule:** Tailoring prompt instructions forbid embedding seniority/level qualifiers (`Junior`, `Jr.`, `Pleno`, `Mid-Level`, `Senior`, `Sr.`, `Estagiário`, `Intern`, `Trainee`, `Staff`, `Principal`, `Lead`, `I/II/III`) in `headline`, leaving seniority classification to the company.
  - Bullets are selected verbatim by default and rendered in the descending relevance order of `selected_bullet_ids` within each entry; rewrites are opt-in exceptions with `reason` and `target_term`.
  - **User-Instructed Additions & Promotion:** Unprompted `added_bullets` (without `custom_instructions`) are flagged as `unprompted_added_bullet`; when explicitly instructed by the user against a valid `entry_id`, they are rendered, scored, and surfaced in Review Studio with a one-click **Save to Profile** action (`POST /api/profile/bullets`).
  - Deterministic post-processing (`app/tailor/postprocess.py`, `app/tailor/skill_reconciler.py`) normalizes split/miscased technical terms (`FastAPI`, `LangChain`, `LLMs`, `APIs`), enforces implied 1st-person past action verbs on Portuguese bullets (`Projetei`, `Construí`, `Implementei` — never 3rd-person `Projetou`), and reconciles `selected_skill_groups` by domain (routing AI, Backend, Cloud/Data, Testing, and Frontend skills to matching groups, translating practice terms to PT-BR, and deduplicating bidirectional aliases like `GCP`/`Google Cloud` and `AWS`/`AWS S3`) so technologies evidenced in selected bullets and present in `MasterProfile` are never dropped or dumped into a generic bucket.
- **Deterministic Verification (`verify_tailored_diff()`):**
  - Flags any unknown `bullet_id` not present in `MasterProfile`.
  - Flags any newly introduced numeric metrics or percentages not present in the original bullet as `VerificationWarning`, normalizing PT/EN thousand and decimal separators (`1,500` == `1.500`) to avoid cross-language false positives.
- **Multi-Template PDF Rendering & Guardrail (`MAX_RESUME_PAGES = 2`):**
  - `app/tailor/template_registry.py` registers selectable ATS HTML templates with **Jake's Resume** (`jakes`, `jakes.html.j2`) as the primary default and **Modern Emerald** (`modern`, `modern.html.j2`) as a secondary option.
  - `UserSearchConfig` persists `default_resume_template` (default `"jakes"`) and `resume_page_size` (`"a4"` or `"letter"`, default `"a4"`), and `TailoredResumeRow` persists `template_id` per tailored resume.
  - `render_tailored_resume_pdf()` renders the selected template via Headless Chromium with the configured `@page` size and checks page count with `pypdf`.
  - Switching templates on an existing tailored resume re-renders via `PATCH /api/jobs/{job_id}/tailor` without re-calling the LLM.
  - If `page_count > 2`, an overflow `VerificationWarning` is surfaced in Review Studio.
- **Language Alignment:** Tailoring auto-detects PT vs EN from the job description and localizes section labels, role titles (`localized_roles`), dates, locations/work modes, education (`localized_education`), languages (`localized_languages`), and bullet text into that target language via `app/tailor/localization.py`.
- **Tailored PDF Download Filename (`app/tailor/filename.py`):** Tailored resumes served by `GET /api/jobs/{job_id}/resume.pdf` use deterministic ASCII hyphen-separated filenames formatted as `<Candidate-Name>-CV-<Company>.pdf` (with safe fallbacks when name or company is blank), mirrored by the frontend download link.
- **Standalone Cover Letter & Email Draft (`app/tailor/cover_letter.py`):**
  - Cover letters and email drafts are generated (`POST /api/jobs/{job_id}/cover-letter`) and edited (`PATCH /api/jobs/{job_id}/cover-letter`) exclusively via the standalone Cover Letter modal without re-tailoring the CV or re-rendering the PDF; a row with `pdf_path = NULL` does not set `has_tailored_resume = True`, and re-tailoring a CV preserves existing `cover_letter_md`, `email_subject`, and `email_body_md`.
  - Supports `mode="standard"` (3 paragraphs signed with `profile.identity.full_name`, never `"Candidato"`), `mode="short"` (LinkedIn Easy Apply format strictly capped at `<= 400` chars with deterministic truncation guardrail), and `mode="email"` (structured `subject` + `body` persisted independently in `email_subject`/`email_body_md` with real candidate contact details from `MasterProfile.identity`, never overwriting `cover_letter_md`), plus client-side `.txt` export (`<Candidate-Name>-Cover-Letter-<Company>.txt` / `<Candidate-Name>-Email-Draft-<Company>.txt`).
  - **Strict Positive Framing:** Cover letter and email draft prompts forbid apologetic caveats or disclaimers about missing skills/frameworks (e.g., *"Embora minha experiência..."*, *"Apesar de não ter experiência..."*, *"While I don't have direct experience..."*) and exclusively highlight real matching skills, transferable technologies, and verified outcomes from `MasterProfile`.
- **Advisory-Only Manual Paste / Clip Insights (`app/matchers/clip_insights.py`):**
  - Manually pasted (`provider="ManualPaste"`) and Chrome-clipped (`provider="ChromeClipper"`) jobs extract optional `application_email` and `compensation_summary` alongside standard metadata and run an advisory LLM Match Assessment (`llm_score`, `llm_reasoning`, `matched_skills`, `missing_skills`) without auto-rejecting the posting; LLM unavailability still fails closed (`502` on extraction failure, `llm_status="PENDING"` on advisory scoring failure).

---

## 6. Recruiter Outreach

- Recruiter LinkedIn URL, connection state (`recruiter_connected`), connection request note (`outreach_connection_md`), and drafted DM (`outreach_dm_md`) are persisted per job on `ApplicationRow` via `PATCH /api/jobs/{job_id}/recruiter` and `POST /api/jobs/{job_id}/outreach-dm`.
- AI outreach drafting (`POST /api/jobs/{job_id}/outreach-dm`) supports `message_type="connection"` and `message_type="dm"` with optional `custom_instructions` (max 500 chars) oriented toward booking a quick interview/chat, **requires** a valid LinkedIn personal profile URL (`linkedin.com/in/<slug>`, failing with HTTP `400` if missing or invalid), deterministically extracts the recruiter's first name from the profile slug for personalized greetings, and strictly enforces `<= 300` characters for `"connection"` notes.
