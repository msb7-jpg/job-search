# Spec Delta

## ADDED Requirements

### Requirement: Keyboard Arrow Navigation in Triage Inbox
`useTriageKeyboard` MUST bind `ArrowRight` to advance selection to the next opening and `ArrowLeft` to move selection to the previous opening in the Triage Inbox, alongside `J` and `K`, while ignoring key events when typing in form inputs or when the Review Studio modal is open.

#### Scenario: Navigating openings with ArrowRight and ArrowLeft
- **WHEN** the user presses `ArrowRight` or `ArrowLeft` in the Triage Inbox with no input focused and Review Studio closed
- **THEN** the active job selection moves to the next (`+1`) or previous (`-1`) opening respectively

#### Scenario: Arrow keys ignored while typing in search input
- **WHEN** the user presses `ArrowLeft` or `ArrowRight` while the search `<input>` is focused
- **THEN** the cursor moves normally inside the input and the selected job does not change
