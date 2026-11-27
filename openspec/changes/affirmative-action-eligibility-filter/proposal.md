# Proposal

## Why

The Layer 2 LLM judge (`avaliar_vaga_com_llm`) currently evaluates experience, location/remote viability, tech stack, and AI-training/factory exclusions, but does not check affirmative-action or demographic eligibility requirements (e.g., *"Vaga afirmativa para pessoas negras"*, *"Vaga exclusiva para mulheres"*, *"Vaga PcD"*). As a result, jobs restricted to demographic groups the candidate does not belong to are approved into the Triage Inbox.

## What Changes

- Add configurable affirmative-action / demographic eligibility preferences to `UserSearchConfig` (`app/core/user_config.py` / `app/data/search_config.json`), allowing the user to specify which affirmative-action categories they are eligible for (defaulting to excluding restricted categories unless opted in).
- Update the Layer 2 LLM judge (`app/matchers/llm_matcher.py`) prompt and evaluation rules to detect demographic/affirmative-action restrictions in job titles and descriptions and reject (`aprovado=False`) roles that do not match the candidate's configured eligibility.
- Expose these eligibility toggles in the Settings / Search Config UI so the user can configure them without editing JSON.

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `job-evaluation`: Add configurable demographic/affirmative-action eligibility rules to `UserSearchConfig` and enforce them in `avaliar_vaga_com_llm()`.
- `dashboard-ui`: Add affirmative-action eligibility preferences to the Settings/Config view.

## Impact

- `app/core/user_config.py` (`UserSearchConfig`)
- `app/matchers/llm_matcher.py` (`avaliar_vaga_com_llm`, `filtrar_vagas_com_llm_em_lote`)
- `app/api/schemas.py` and `app/api/routers/config.py` (if schema updates needed)
- `web/src/features/settings/` (eligibility toggles)
- `tests/` (LLM judge unit tests for affirmative-action filtering)
