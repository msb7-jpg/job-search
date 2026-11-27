# Spec Delta

## ADDED Requirements

### Requirement: Affirmative-Action Demographic Eligibility Filtering
`UserSearchConfig` MUST store configurable affirmative-action / demographic eligibility preferences, and `avaliar_vaga_com_llm()` MUST reject (`aprovado=False`) roles restricted to demographic groups the candidate has not opted into.

#### Scenario: Rejecting an affirmative-action role for a non-eligible group
- **WHEN** a job title or description specifies an affirmative-action restriction (e.g., *"Vaga afirmativa para pessoas negras"*, *"Exclusiva para mulheres"*, *"Vaga PcD"*) not enabled in `UserSearchConfig`
- **THEN** `avaliar_vaga_com_llm()` returns `aprovado=False` with a clear `justificativa` citing the demographic eligibility mismatch

#### Scenario: Allowing an affirmative-action role when opted in
- **WHEN** the candidate enables a specific affirmative-action category in `UserSearchConfig` and a job targets that category while meeting all other rules
- **THEN** `avaliar_vaga_com_llm()` does not reject the job on demographic grounds
