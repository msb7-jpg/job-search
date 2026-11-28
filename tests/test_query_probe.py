from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient

from app.api.main import app
from app.models.job import JobItem
from app.providers import probe as probe_module


@pytest.fixture(autouse=True)
def _clear_probe_cooldowns() -> Generator[None]:
    probe_module.reset_probe_cooldowns()
    yield
    probe_module.reset_probe_cooldowns()


def _fake_job(index: int, provider: str = "LinkedIn") -> JobItem:
    return JobItem(
        job_id=f"{provider.lower()}-{index}",
        titulo=f"Python Developer #{index}",
        empresa=f"Company {index}",
        localizacao="Remote",
        link=f"https://example.com/jobs/{provider.lower()}-{index}",
        data_postagem="2026-11-28",
        provider=provider,
    )


def test_probe_query_rejects_blank_query() -> None:
    client = TestClient(app)
    response = client.post("/api/config/probe-query", json={"target": "jobs", "query": "   "})
    assert response.status_code == 422


def test_probe_query_jobs_returns_samples_and_enforces_cooldown(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        probe_module,
        "buscar_vagas_linkedin_guest",
        lambda **kwargs: [_fake_job(idx) for idx in range(1, 11)],
    )
    client = TestClient(app)

    first = client.post(
        "/api/config/probe-query",
        json={"target": "jobs", "query": "Python FastAPI", "use_proxy": True},
    )
    assert first.status_code == 200
    payload = first.json()
    assert payload["provider"] == "LinkedIn"
    assert payload["count"] == 10
    assert payload["is_truncated"] is True
    assert len(payload["samples"]) == 5
    assert payload["cooldown_seconds"] == probe_module.PROBE_COOLDOWN_SECONDS

    second = client.post(
        "/api/config/probe-query",
        json={"target": "jobs", "query": "Django", "use_proxy": True},
    )
    assert second.status_code == 429
    assert int(second.headers["Retry-After"]) >= 1


def test_probe_query_ats_and_inhire_targets(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        probe_module,
        "buscar_vagas_gupy_por_query",
        lambda **kwargs: [_fake_job(1, "Gupy"), _fake_job(2, "Gupy")],
    )
    monkeypatch.setattr(
        probe_module,
        "buscar_vagas_candidatas_inhire",
        lambda **kwargs: [_fake_job(3, "InHire")],
    )
    client = TestClient(app)

    ats_res = client.post("/api/config/probe-query", json={"target": "ats", "query": "FastAPI"})
    assert ats_res.status_code == 200
    assert ats_res.json()["provider"] == "Gupy"
    assert ats_res.json()["count"] == 2
    assert ats_res.json()["is_truncated"] is False

    inhire_res = client.post("/api/config/probe-query", json={"target": "inhire", "query": "python"})
    assert inhire_res.status_code == 200
    assert inhire_res.json()["provider"] == "InHire"
    assert inhire_res.json()["count"] == 1
