# Feature Spec: Paste Job with AI Insights & Email Draft Cover Letter

## Overview

1. **In-App Paste Job with Advisory AI Insights:**
   - Global `+ Paste Job` button in `AppHeader` opens a 2-step Radix `Dialog` (`PasteJobModal`).
   - Step 1 accepts raw pasted job text (capturing clipboard `text/html` when available) and an optional URL, calling stateless `POST /api/jobs/clip/preview` to extract structured fields (`title`, `company`, `location`, `work_model`, `seniority`, `description_md`, `application_email`, `compensation_summary`) and compute advisory LLM Match Insights (`llm_score`, `llm_reasoning`, `matched_skills`, `missing_skills`) against `MasterProfile` + `UserSearchConfig`.
   - Step 2 displays editable metadata and the AI Match Assessment card, letting the user choose **Add to Inbox** (`NEW`), **Save to Tracker** (`SAVED`), or **Save & Tailor** (`SAVED` → opens Review Studio) via `POST /api/jobs/clip` without duplicate LLM calls.
   - Manually pasted/clipped jobs are **advisory-only** (never auto-rejected into Rejections; fail-closed `PENDING` if LLM is unreachable).
   - `JobDetailPane` displays `missing_skills`, `compensation_summary`, `application_email`, and guards the external `Open` link against synthetic `clip://` URLs.

2. **Email Draft Cover Letter Mode (`email`):**
   - Extends `CoverLetterCard` (`Standard` | `Short · LinkedIn (≤400)` | `Email Draft`) using `role="tablist"` / `role="tab"`.
   - Generates a structured `{ subject, body }` email draft grounded in `MasterProfile` with strict positive framing and real candidate signature details.
   - Persists `email_subject` and `email_body_md` independently on `TailoredResumeRow` without overwriting `cover_letter_md` or triggering CV PDF re-rendering.
   - Provides **Copy Subject**, **Copy Body**, **Save Email Draft**, and **Open in Mail** (`mailto:`) pre-filled with `application_email` when extracted.
