"""Shared fixtures and LLM-as-a-Judge helper for on-demand AI evaluation tests."""

from __future__ import annotations

import json

import pytest
import requests

from app.core.config import settings
from app.matchers.llm_matcher import _extrair_json_resposta, _montar_headers_llm, verificar_servidor_llm_ativo


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    """Automatically tag every test under tests/evals/ with @pytest.mark.eval."""
    for item in items:
        if "evals" in item.path.parts:
            item.add_marker(pytest.mark.eval)


@pytest.fixture(scope="session")
def live_llm_settings():
    """Verify a real OpenAI-compatible LLM server is reachable before running evals."""
    active, detected_model = verificar_servidor_llm_ativo(
        base_url=settings.llm_base_url,
        api_key=settings.llm_api_key,
        timeout=5,
    )
    if not active:
        pytest.skip(f"Live LLM server not reachable at {settings.llm_base_url}; skipping real AI evals.")

    resolved = settings.model_copy()
    if not resolved.llm_model_name and detected_model:
        resolved.llm_model_name = detected_model
    return resolved


def judge_with_llm(criterion: str, artifact_text: str, active_settings) -> tuple[bool, str]:
    """Use LLM-as-a-Judge to evaluate a semantic criterion on a real model output."""
    system_prompt = (
        "You are a strict QA semantic evaluator (LLM-as-a-Judge).\n"
        "Evaluate whether the CANDIDATE OUTPUT satisfies the GIVEN CRITERION.\n"
        'Respond ONLY with valid JSON: {"passed": true or false, "reason": "short explanation"}'
    )
    user_prompt = f"=== CRITERION ===\n{criterion}\n\n=== CANDIDATE OUTPUT ===\n{artifact_text}"
    url = f"{active_settings.llm_base_url.rstrip('/')}/chat/completions"
    resp = requests.post(
        url,
        headers=_montar_headers_llm(active_settings.llm_api_key),
        json={
            "model": active_settings.llm_model_name,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": 0.0,
            "response_format": {"type": "json_object"},
        },
        timeout=max(active_settings.llm_timeout, 60),
    )
    resp.raise_for_status()
    content = resp.json()["choices"][0]["message"]["content"]
    parsed = _extrair_json_resposta(content)
    if not parsed:
        return False, f"Invalid judge JSON: {json.dumps(content)}"
    return bool(parsed.get("passed", False)), str(parsed.get("reason", ""))
