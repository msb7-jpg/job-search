"""Unit and API tests for hyphenated CV download filenames and standalone cover letter generation."""

from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

import app.api.deps as api_deps
import app.api.routers.cover_letter as cover_letter_router
import app.api.routers.tailor as tailor_router
import app.tailor.cover_letter as cover_letter_service
from app.api.main import create_app
from app.db import (
    ApplicationRow,
    JobRow,
    TailoredResumeRow,
    get_tailored_job_ids,
    init_db,
)
from app.models.profile import (
    ExperienceBullet,
    ExperienceEntry,
    MasterProfile,
    ProfileIdentity,
    SkillGroup,
)
from app.tailor.filename import build_resume_download_filename
from app.tailor.prompts import build_tailor_system_prompt


def _sample_profile() -> MasterProfile:
    return MasterProfile(
        identity=ProfileIdentity(
            full_name="Miguel Silva Barbosa",
            headline="Full Stack Engineer",
            email="miguel@example.com",
        ),
        default_summary="Full Stack Engineer with Python, FastAPI, SQL, and TypeScript/React experience.",
        experiences=[
            ExperienceEntry(
                id="exp_1",
                company="Acme Corp",
                role="Software Engineer",
                bullets=[
                    ExperienceBullet(
                        id="exp_1_b1",
                        text="Built FastAPI microservices and SQL queries cutting DB overhead by 90%.",
                        tags=["python", "fastapi", "sql"],
                    )
                ],
            )
        ],
        skill_groups=[SkillGroup(category="Core", skills=["Python", "FastAPI", "TypeScript", "React", "SQL"])],
    )


def test_build_resume_download_filename_uses_hyphens_and_sanitizes() -> None:
    assert (
        build_resume_download_filename("Miguel Silva Barbosa", "NTT DATA Europe & Latam", 42)
        == "Miguel-Silva-Barbosa-CV-NTT-DATA-Europe-Latam.pdf"
    )
    assert build_resume_download_filename("José Ávila", "São Paulo Tech!", 7) == "Jose-Avila-CV-Sao-Paulo-Tech.pdf"
    assert build_resume_download_filename("", "Stripe", 9) == "CV-Stripe.pdf"
    assert build_resume_download_filename("Ana Silva", "", 15) == "Ana-Silva-CV-Job-15.pdf"
    assert build_resume_download_filename("", "", 99) == "CV-Job-99.pdf"


def test_tailor_prompt_includes_positive_framing_when_cover_letter_enabled() -> None:
    prompt_with = build_tailor_system_prompt("pt", "Portuguese (pt-BR)", include_cover_letter=True)
    prompt_without = build_tailor_system_prompt("pt", "Portuguese (pt-BR)", include_cover_letter=False)
    assert "COVER LETTER POSITIVE FRAMING" in prompt_with
    assert "Embora minha experiência" in prompt_with
    assert "Candidato" in prompt_with
    assert "COVER LETTER POSITIVE FRAMING" not in prompt_without


def test_resume_pdf_endpoint_sets_hyphenated_candidate_and_company_filename(tmp_path: Path, monkeypatch) -> None:
    db_path = tmp_path / "test.db"
    engine = init_db(db_path)
    pdf_file = tmp_path / "tailored.pdf"
    pdf_file.write_bytes(b"%PDF-1.4\n%%EOF\n")

    with Session(engine) as session:
        job = JobRow(
            url_hash="hash_fn_1",
            canonical_key="ck_fn_1",
            external_id="ext_fn_1",
            provider="LinkedIn",
            title="Full Stack Engineer",
            company="NTT DATA Europe & Latam",
            location="Remote",
            work_model="Remoto",
            seniority="Júnior",
            url="https://example.com/jobs/1",
            description_md="Python FastAPI TypeScript",
        )
        session.add(job)
        session.flush()
        session.add(ApplicationRow(job_id=job.id, status="SAVED"))
        session.add(
            TailoredResumeRow(
                job_id=job.id,
                base_profile_version="v1",
                diff_json="{}",
                pdf_path=str(pdf_file),
            )
        )
        session.commit()
        job_id = job.id

    monkeypatch.setattr(tailor_router, "load_master_profile", _sample_profile)
    app = create_app()

    def _override_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[api_deps.get_db_session] = _override_session
    client = TestClient(app)

    resp = client.get(f"/api/jobs/{job_id}/resume.pdf")
    assert resp.status_code == 200
    assert 'filename="Miguel-Silva-Barbosa-CV-NTT-DATA-Europe-Latam.pdf"' in resp.headers["content-disposition"]


def test_standalone_cover_letter_short_and_standard_without_pdf_rerender(tmp_path: Path, monkeypatch) -> None:
    db_path = tmp_path / "test_cl.db"
    engine = init_db(db_path)

    with Session(engine) as session:
        job = JobRow(
            url_hash="hash_cl_1",
            canonical_key="ck_cl_1",
            external_id="ext_cl_1",
            provider="LinkedIn",
            title="Desenvolvedor Full Stack",
            company="NTT DATA",
            location="Remote",
            work_model="Remoto",
            seniority="Júnior",
            url="https://example.com/jobs/2",
            description_md="Buscamos dev Python FastAPI SQL TypeScript Angular.",
        )
        session.add(job)
        session.flush()
        session.add(ApplicationRow(job_id=job.id, status="SAVED"))
        session.commit()
        job_id = job.id

    captured_prompts: list[dict] = []

    def _fake_completion(*, base_url: str, api_key: str, payload: dict, timeout: int) -> str:
        _ = (base_url, api_key, timeout)
        captured_prompts.append(payload)
        system_prompt = payload["messages"][0]["content"]
        if "MAXIMUM 400 CHARACTERS" in system_prompt:
            return (
                "Olá! Tenho forte vivência em Python, FastAPI, SQL e TypeScript/React, tendo reduzido em 90% "
                "o overhead de consultas em microsserviços escaláveis. Quero contribuir imediatamente como "
                "Desenvolvedor Full Stack na NTT DATA com entregas sólidas, testes automatizados e foco em "
                "arquitetura limpa de alta performance para o time de engenharia desde o primeiro dia de atuação."
            )
        return (
            "Prezada equipe da NTT DATA,\n\n"
            "Tenho sólida experiência em Python, FastAPI, SQL e TypeScript/React.\n\n"
            "Atenciosamente,\nMiguel Silva Barbosa"
        )

    monkeypatch.setattr(cover_letter_router, "load_master_profile", _sample_profile)
    monkeypatch.setattr(cover_letter_service, "post_chat_completion", _fake_completion)
    app = create_app()

    def _override_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[api_deps.get_db_session] = _override_session
    client = TestClient(app)

    # 1. Generate short (<=400 chars) cover letter BEFORE tailoring any CV
    short_res = client.post(
        f"/api/jobs/{job_id}/cover-letter",
        json={"mode": "short", "custom_instructions": "Destaque FastAPI e SQL"},
    )
    assert short_res.status_code == 200
    short_data = short_res.json()
    assert short_data["mode"] == "short"
    assert short_data["char_count"] <= 400
    assert len(short_data["cover_letter_md"]) <= 400

    # Verify positive-framing rules and full_name were sent to LLM
    system_text = captured_prompts[0]["messages"][0]["content"]
    user_text = captured_prompts[0]["messages"][1]["content"]
    assert "POSITIVE FRAMING" in system_text
    assert "Embora minha experiência" in system_text
    assert "Miguel Silva Barbosa" in user_text
    assert "Destaque FastAPI e SQL" in user_text

    # Standalone cover letter must NOT falsely mark has_tailored_resume=True
    detail_res = client.get(f"/api/jobs/{job_id}")
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["has_tailored_resume"] is False
    assert detail["tailored_resume"]["cover_letter_md"] == short_data["cover_letter_md"]
    assert detail["tailored_resume"]["pdf_path"] is None

    with Session(engine) as session:
        assert get_tailored_job_ids(session, [job_id]) == set()

    # 2. Generate standard cover letter
    std_res = client.post(f"/api/jobs/{job_id}/cover-letter", json={"mode": "standard"})
    assert std_res.status_code == 200
    assert "Miguel Silva Barbosa" in std_res.json()["cover_letter_md"]

    # 3. Manual PATCH saves without creating or touching a PDF
    patch_res = client.patch(
        f"/api/jobs/{job_id}/cover-letter",
        json={"cover_letter_md": "Edited cover letter text"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["cover_letter_md"] == "Edited cover letter text"
