# Tasks

## 1. Configuration & LLM Judge Rule

- [ ] 1.1 Add `affirmative_action_eligible: list[str]` (default `[]`) to `UserSearchConfig` in `app/core/user_config.py` and update `app/api/schemas.py` / `app/api/routers/config.py` if needed, verifying config load/save tests pass
- [ ] 1.2 Add Rule 5 (affirmative-action / demographic eligibility check) to `avaliar_vaga_com_llm()` and pass `user_config.affirmative_action_eligible` from `filtrar_vagas_com_llm_em_lote()` in `app/matchers/llm_matcher.py`
- [ ] 1.3 Add unit tests in `tests/` verifying `avaliar_vaga_com_llm()` rejects affirmative-action roles (e.g., *"Vaga afirmativa para pessoas negras"*, *"Mulheres"*, *"PcD"*) when not opted in and allows them when opted in

## 2. Settings UI & Verification

- [ ] 2.1 Add an Affirmative-Action Eligibility checkbox group to `web/src/features/settings/` bound to `UserSearchConfig.affirmative_action_eligible`
- [ ] 2.2 Run `make gen-api-types` and `make check` and verify exit code `0`
