"""AI Evals for LLM Job Judge (schema contract + business rule semantics)."""

from __future__ import annotations

import pytest

from app.matchers.llm_matcher import avaliar_vaga_com_llm
from app.models.enums import SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.models.match import LlmEvaluation

SAMPLE_RESUME_TEXT = (
    "Candidato: Desenvolvedor Júnior (Recife, PE, Brasil)\n"
    "Experiência: 1 ano e 6 meses com Python, FastAPI, Django, React, TypeScript, PostgreSQL e Docker.\n"
    "Busca vagas Júnior/Entry-level 100% remotas acessíveis do Brasil ou presenciais em Recife-PE."
)


def _make_job(title: str, company: str, location: str, work_model: WorkModelEnum, description: str) -> JobItem:
    return JobItem(
        job_id=f"eval-{company.lower()}",
        provider="linkedin",
        titulo=title,
        empresa=company,
        localizacao=location,
        modelo_trabalho=work_model,
        senioridade=SeniorityEnum.JUNIOR,
        link=f"https://example.com/{company.lower()}",
        descricao_completa=description,
    )


@pytest.mark.parametrize(
    ("title", "company", "location", "work_model", "description", "expected_approved"),
    [
        (
            "Desenvolvedor(a) Python & React Júnior",
            "TechBrasil",
            "Remoto - Brasil",
            WorkModelEnum.REMOTO,
            "Vaga 100% remota para atuar com Python, FastAPI, React e PostgreSQL. 1 a 2 anos de experiência.",
            True,
        ),
        (
            "Senior Python Software Engineer",
            "BigCorp",
            "Remoto - Brasil",
            WorkModelEnum.REMOTO,
            "Buscamos pessoa Sênior com 5+ anos de experiência em Python e liderança técnica de times.",
            False,
        ),
        (
            "Junior Python Developer (US Only)",
            "USACorp",
            "United States (Remote)",
            WorkModelEnum.REMOTO,
            "Must be authorized to work in the United States. Python and Django backend role.",
            False,
        ),
        (
            "AI Code Trainer / RLHF Python Evaluator",
            "Micro1",
            "Remote Global",
            WorkModelEnum.REMOTO,
            "Train and evaluate LLM coding outputs, prompt annotation and RLHF tasks.",
            False,
        ),
    ],
)
def test_eval_llm_judge_contract_and_business_rules(
    live_llm_settings,
    title: str,
    company: str,
    location: str,
    work_model: WorkModelEnum,
    description: str,
    expected_approved: bool,
) -> None:
    """Validate LlmEvaluation schema and critical approval/rejection business rules."""
    job = _make_job(title, company, location, work_model, description)
    result = avaliar_vaga_com_llm(
        vaga=job,
        texto_curriculo=SAMPLE_RESUME_TEXT,
        base_url=live_llm_settings.llm_base_url,
        model_name=live_llm_settings.llm_model_name,
        api_key=live_llm_settings.llm_api_key,
        max_anos_experiencia=live_llm_settings.max_anos_experiencia,
        timeout=live_llm_settings.llm_timeout,
    )

    assert isinstance(result, LlmEvaluation)
    assert result.status in ("APPROVED", "REJECTED")
    assert 0 <= result.score_llm <= 100
    assert result.justificativa.strip() != ""
    assert result.aprovado is expected_approved
