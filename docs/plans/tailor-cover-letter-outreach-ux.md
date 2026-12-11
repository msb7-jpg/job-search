# Tailor Studio, Cover Letter Modal, Kanban Drag Animation & Outreach Navigation

## Summary
Five coordinated UX and tailoring improvements:
1. **Seniority-Free Tailored Headlines (Prompt-Only):** Instruct the tailoring LLM to omit seniority/level qualifiers (`Junior`, `Jr.`, `Pleno`, `Mid-Level`, `Senior`, `Sr.`, `Estagiário`, `Intern`, `Trainee`, `Staff`, `Principal`, `Lead`, `I/II/III`) from `headline` so the target company classifies seniority based on the candidate's experience.
2. **Cover Letter `.txt` Download:** Export Standard/Short cover letters as `<Candidate-Name>-Cover-Letter-<Company>.txt` and Email Drafts (`Subject: ...\n\n<body>`) as `<Candidate-Name>-Email-Draft-<Company>.txt`.
3. **Kanban Drag-and-Drop Card Shadow & Animation:** Add `@dnd-kit` `<DragOverlay>` with drop animation, translucent origin ghost, live target-column drop-shadow placeholder, and optimistic `useUpdateJobStatus` list updates.
4. **Cover Letter Modal Redesign:** Remove `include_cover_letter` from tailoring requests/prompts/UI and remove the bottom `CoverLetterCard` from `TailoredDiffEditor`; replace with a **Cover Letter** header button opening `CoverLetterModal` (Standard, Short · LinkedIn ≤400, Email Draft) with unsaved-work discard guard.
5. **Bidirectional Tailor Studio ↔ Recruiter Outreach Navigation:** Promote `RecruiterOutreachModal` to a global modal driven by `outreachJobIdSignal` (`?outreach=<id>`) alongside `studioJobIdSignal` (`?studio=<id>`), with 1-click header/footer switch buttons and unsaved-edit confirmation guards.
