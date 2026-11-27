# Spec Delta

## ADDED Requirements

### Requirement: Restored Unevaluated Job Display in Triage Inbox
`TriageInboxPage` MUST display manually restored `NEW` jobs even when they are not `LLM_STATUS.APPROVED`, and surface a clear status badge indicating whether the job is `PENDING` or `REJECTED` by the LLM judge.

#### Scenario: Clicking Restore on an unevaluated job in Ignored tab
- **WHEN** the user views an `IGNORED` job with `PENDING`, `REJECTED`, or missing LLM evaluation and clicks **Restore**
- **THEN** the job moves out of `Ignored`, appears in the `New` tab, and shows a non-approved LLM status indicator in the list/detail pane
