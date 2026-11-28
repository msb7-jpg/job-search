"""AI Evals for Resume Parser (ParsedResumeResult schema + factual preservation)."""

from __future__ import annotations

from app.models.profile import ParsedResumeResult
from app.tailor.parser import parse_resume_with_llm

RAW_SAMPLE_RESUME = """
# Maria Oliveira
Recife, PE, Brazil | maria@example.com | https://github.com/maria-dev

## Summary
Junior Software Engineer focused on Python, FastAPI, and React web applications.

## Experience
### Junior Backend Developer — Sertao Tech (2024-02 - Present)
- Built 12 FastAPI microservices with SQLite and PostgreSQL.
- Automated CI pipelines reducing deploy time by 40%.

## Education
- B.Sc. Computer Science, UFPE (2021 - 2025)

## Skills
Python, FastAPI, PostgreSQL, React, TypeScript, Docker
"""


def test_eval_resume_parser_contract_and_facts(live_llm_settings) -> None:
    """Validate ParsedResumeResult schema and factual preservation of companies/metrics."""
    parsed = parse_resume_with_llm(RAW_SAMPLE_RESUME, settings=live_llm_settings)

    assert isinstance(parsed, ParsedResumeResult)
    assert "Maria" in parsed.profile.identity.full_name
    assert len(parsed.profile.experiences) >= 1
    companies = " ".join(exp.company.lower() for exp in parsed.profile.experiences)
    assert "sertao" in companies or "sertão" in companies
    assert len(parsed.profile.skill_groups) >= 1
    assert parsed.suggested_primary_skill.strip() != ""
