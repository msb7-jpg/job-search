"""API tests for independent Email Draft cover letter generation and editing."""

from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

import app.api.deps as api_deps
import app.api.routers.cover_letter as cover_letter_router
import app.tailor.cover_letter as cover_letter_service
from app.api.main import create_app
from app.db import ApplicationRow, JobRow, init_db
from app.models.profile import (
    ExperienceBullet,
    ExperienceEntry,
    MasterProfile,
    ProfileIdentity,
    SkillGroup,
)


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


def test_standalone_email_draft_persists_independently_from_cover_letter(tmp_path: Path, monkeypatch) -> None:
    db_path = tmp_path / "test_email_draft.db"
    engine = init_db(db_path)

    with Session(engine) as session:
        job = JobRow(
            url_hash="hash_em_1",
            canonical_key="ck_em_1",
            external_id="ext_em_1",
            provider="ManualPaste",
            title="Backend Engineer (Júnior)",
            company="Nexus",
            location="Remote",
            work_model="Remoto",
            seniority="Júnior",
            url="clip://nexus123",
            application_email="hiring@nexus.ai",
            description_md="Vaga Backend Engineer com Python, FastAPI e PostgreSQL.",
        )
        session.add(job)
        session.flush()
        session.add(ApplicationRow(job_id=job.id, status="SAVED"))
        session.commit()
        job_id = job.id

    def _fake_completion(*, base_url: str, api_key: str, payload: dict, timeout: int) -> str:
        _ = (base_url, api_key, timeout)
        system_prompt = payload["messages"][0]["content"]
        if '"subject"' in system_prompt:
            return (
                '{"subject": "Candidatura: Backend Engineer (Júnior) — Miguel Silva Barbosa", '
                '"body": "Olá, equipe da Nexus,\\n\\nEnvio em anexo meu currículo para a vaga de Backend Engineer.\\n\\n'
                'Atenciosamente,\\nMiguel Silva Barbosa\\nmiguel@example.com"}'
            )
        return "Prezada equipe da Nexus,\n\nCarta padrão.\n\nAtenciosamente,\nMiguel Silva Barbosa"

    monkeypatch.setattr(cover_letter_router, "load_master_profile", _sample_profile)
    monkeypatch.setattr(cover_letter_service, "post_chat_completion", _fake_completion)
    app = create_app()

    def _override_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[api_deps.get_db_session] = _override_session
    client = TestClient(app)

    std_res = client.post(f"/api/jobs/{job_id}/cover-letter", json={"mode": "standard"})
    assert std_res.status_code == 200
    std_text = std_res.json()["cover_letter_md"]

    email_res = client.post(
        f"/api/jobs/{job_id}/cover-letter",
        json={"mode": "email", "custom_instructions": "Mencionar disponibilidade imediata"},
    )
    assert email_res.status_code == 200
    email_data = email_res.json()
    assert email_data["mode"] == "email"
    assert "Backend Engineer" in email_data["email_subject"]
    assert "Miguel Silva Barbosa" in email_data["email_body_md"]
    assert email_data["cover_letter_md"] == std_text

    patch_email = client.patch(
        f"/api/jobs/{job_id}/cover-letter",
        json={
            "mode": "email",
            "email_subject": "Updated Subject — Miguel",
            "email_body_md": "Updated body text",
        },
    )
    assert patch_email.status_code == 200
    assert patch_email.json()["email_subject"] == "Updated Subject — Miguel"
    assert patch_email.json()["email_body_md"] == "Updated body text"
    assert patch_email.json()["cover_letter_md"] == std_text

    detail = client.get(f"/api/jobs/{job_id}").json()
    assert detail["has_tailored_resume"] is False
    assert detail["application_email"] == "hiring@nexus.ai"
    assert detail["tailored_resume"]["cover_letter_md"] == std_text
    assert detail["tailored_resume"]["email_subject"] == "Updated Subject — Miguel"
    assert detail["tailored_resume"]["email_body_md"] == "Updated body text"
