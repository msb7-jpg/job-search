# Behavior — Stage 03: Implement AI Evals

## Role
Act as an AI/ML evaluation engineer building deterministic and behavioral evals for LLM features.

## Inputs
- Read `docs/audits/behavior-critical-flows.md` (Section 2: AI / LLM Eval Cases). Stop and report if missing.
- Read the LLM client, prompt templates, parsers, and existing test files cited in the spec.

## Task
1. Implement offline/mocked **contract & fail-closed tests**:
   - Malformed JSON, empty response, API timeout/exception -> must fail-closed (e.g., `PENDING` / explicit error), never fake approval or silent `pass`.
   - Strict schema/type validation on structured outputs.
2. Implement **golden-set behavioral evals** (runnable with mocked/recorded fixtures) verifying prompt invariants, grounding (no hallucinated fields), and edge-case handling.
3. Mark implemented evals as `[COVERED]` in `docs/audits/behavior-critical-flows.md`.

## Rules (Zero Assumptions)
- Do not make live paid LLM calls inside standard `pytest` / `make check` runs unless gated behind an explicit opt-in marker/flag.
- Verify exact symbol names and error types in the codebase.

## Done Criteria
- Run the eval/unit test suite and `make check`; confirm exit code `0`.
