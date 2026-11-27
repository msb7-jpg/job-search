# Spec Delta

## ADDED Requirements

### Requirement: Real-Time Backend-Driven Loading UI
`TailoringProgressView` and `ResumeImporterCard` MUST render live progress driven exclusively by backend SSE stage events rather than simulated frontend timers or static spinners.

#### Scenario: Displaying live backend stages in Tailor Studio
- **WHEN** the user triggers tailoring in `ReviewStudioModal`
- **THEN** `TailoringProgressView` updates active/done stages and insight lines strictly from incoming SSE events until the `complete` or `error` event arrives

#### Scenario: Displaying live backend stages in Resume Parser
- **WHEN** the user clicks **Parse Resume with LLM** in `ResumeImporterCard`
- **THEN** the UI displays real-time backend parsing stages from the SSE stream instead of only a static `Parsing...` button label

### Requirement: Headline Before-and-After Diff View
`TailoredDiffEditor` MUST render a word-level before/after diff (`BeforeAfterDiffCard`) for `Headline` comparing `MasterProfile.identity.headline` against `diffDraft.tailored_headline`, matching the `Tailored Summary` diff UX.

#### Scenario: Viewing headline changes
- **WHEN** the tailored `headline` differs from the candidate's original `MasterProfile` headline
- **THEN** `TailoredDiffEditor` renders the inline red/green word diff above the `Headline` input

### Requirement: Integrated Missing Keywords Presentation
`AtsScoreSidebar` MUST NOT render a separate `"Honest Missing Keywords (not faked)"` callout box; instead, missing keywords MUST be surfaced cleanly inside the relevant `Keyword Match` / `Skills Alignment` section card.

#### Scenario: Inspecting missing keywords
- **WHEN** a tailored resume has unmatched JD keywords
- **THEN** those missing keywords appear inside the expandable `Keyword Match` or `Skills Alignment` section card without a standalone yellow callout box
