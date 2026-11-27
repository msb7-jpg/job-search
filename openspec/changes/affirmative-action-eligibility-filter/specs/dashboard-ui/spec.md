# Spec Delta

## ADDED Requirements

### Requirement: Affirmative-Action Eligibility Preferences UI
The Settings / Search Config view MUST expose toggles for affirmative-action / demographic eligibility categories persisted in `UserSearchConfig`.

#### Scenario: Toggling affirmative-action eligibility in Settings
- **WHEN** the user toggles an affirmative-action eligibility option in Settings and saves
- **THEN** `PUT /api/config` persists the updated eligibility list in `app/data/search_config.json` and subsequent LLM evaluations respect it
