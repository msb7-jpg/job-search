# UX Screen Audit — Recruiter Outreach (`01-audit-screen-ux.md`)

Audit executed per `.agents/prompts/04-ux-product/01-audit-screen-ux.md` focusing on **task efficiency and cognitive load** for the Recruiter Outreach modal (`web/src/features/tracker/components/RecruiterOutreachModal.tsx`).

---

## Pre-Refactor Findings (Baseline)

1. **5-Second Clarity**
   - `RecruiterOutreachModal.tsx:31-83` placed connection status, mode toggle, AI drafting, and message editing at the same visual hierarchy, making the 3-step sequence (Link -> Angle/Generate -> Review/Copy) less obvious.
2. **Missing Decision Context**
   - `RecruiterLinkSection.tsx:34-46` did not surface the extracted recruiter first name, leaving the user unsure whether the profile URL was parsed before calling the LLM.
   - `RecruiterOutreachFields.tsx:35-80` lacked a pre-generation instructions input or quick presets (e.g., referencing the submitted application for a 15-min chat vs. a 2-day follow-up).
3. **Noise & Excess**
   - `RecruiterOutreachModal.tsx:37-39` duplicated the `Connected` / `Not connected` state already shown on `RecruiterLinkSection.tsx:54-63`.
   - `RecruiterOutreachFields.tsx:141-146` displayed verbose static helper copy underneath the textarea.
4. **Friction & Error Prevention**
   - Without pre-generation instructions, users had to draft a generic message and manually rewrite it for follow-ups or specific project highlights.
   - The `Draft` button sat inline with `Copy` (`RecruiterOutreachFields.tsx:62-78`) instead of separating generation inputs from output actions.
5. **Cut / Add / Move**
   - **REMOVE:** Duplicate connection status badge in the modal header and static helper prose beneath the output textarea.
   - **ADD:** Live `Greeting: <FirstName>` badge on valid `/in/<slug>` URLs, an `Instructions for AI (optional)` input with `Applied · 15m chat` and `2-day follow-up` presets, and a clear top-down composer card.
   - **MOVE:** Group format toggle + instructions + primary **Draft** button above the generated message editor + **Copy** button.
