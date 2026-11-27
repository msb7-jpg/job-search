# Design

## Context

See `proposal.md` for motivation. `avaliar_vaga_com_llm()` in `app/matchers/llm_matcher.py` currently builds a 4-rule system prompt (experience, remote/location, tech stack, AI training/factory exclusion) and does not receive any demographic eligibility preferences from `UserSearchConfig`.

## Goals / Non-Goals

**Goals:**
- Let the candidate explicitly declare which affirmative-action categories they are eligible for (e.g., `pessoas_negras`, `mulheres`, `pcd`, `lgbtqia`, `indigenas_quilombolas`, `50_plus`).
- Enforce affirmative-action eligibility as Rule 5 in `avaliar_vaga_com_llm()`.

**Non-Goals:**
- Guessing or inferring sensitive demographic attributes from the candidate's resume text without explicit user configuration.

## Decisions

- **Config field in `UserSearchConfig`**: Add `affirmative_action_eligible: list[str] = Field(default_factory=list)` (empty by default, meaning all demographic-restricted affirmative-action roles are excluded unless explicitly opted in).
  - *Alternative considered*: Hardcoding exclusions in the prompt. Rejected because different candidates (and even "pardos" vs. "pessoas negras" depending on self-declaration) have different eligibility rules, and `GEMINI.md` forbids hardcoded personal data.
- **Prompt Rule 5 in `avaliar_vaga_com_llm()`**: Inject the list of allowed affirmative-action categories (or `"Nenhuma — rejeitar qualquer vaga afirmativa/exclusiva para grupos específicos"`) into Rule 5 of the system prompt. Keep `filtrar_vagas_com_llm_em_lote()` passing `user_config.affirmative_action_eligible` down to `avaliar_vaga_com_llm()`.
- **Settings UI**: Render a clean checkbox group in `web/src/features/settings/` for `affirmative_action_eligible` with human-readable labels (e.g., *Pessoas Negras (Pretos/Pardos)*, *Mulheres*, *PcD*, *LGBTQIA+*, *50+*).

## Risks / Trade-offs

- **False positives on diversity statements**: Many companies include generic EEO/diversity footers (*"Incentivamos candidaturas de grupos sub-representados"*). Rule 5 MUST distinguish *exclusive/affirmative* roles (*"vaga afirmativa para..."*, *"vaga exclusiva para..."*) from generic inclusive-hiring statements so normal jobs are not over-rejected.
