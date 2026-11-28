"""Isolated FastAPI E2E server with deterministic Fake LLM & DB/config reset/seed routes."""

from __future__ import annotations

import json
import os
import shutil
import tempfile
from pathlib import Path
from typing import Any

import uvicorn
from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.api.main import create_app
from app.core.user_config import UserSearchConfig, save_search_config
from app.db import (
    ApplicationRow,
    Base,
    JobEvaluationRow,
    JobRow,
    compute_canonical_key,
    compute_url_hash,
    init_db,
)
from app.models.profile import (
    EducationEntry,
    ExperienceBullet,
    ExperienceEntry,
    MasterProfile,
    ProfileIdentity,
    SkillGroup,
    save_master_profile,
)
from tests.e2e.fake_llm_server import FakeLlmState, start_fake_llm_server

E2E_DATA_DIR = Path(os.environ.get("DATA_DIR", str(Path(tempfile.gettempdir()) / "job_search_e2e_data")))


class SeedJobSpec(BaseModel):
    """Minimal job specification for E2E database seeding."""

    provider: str = "linkedin"
    title: str
    company: str
    location: str = "Remote - Brazil"
    work_model: str = "Remoto"
    seniority: str = "Júnior"
    url: str
    description_md: str = "Python FastAPI React TypeScript PostgreSQL"
    layer1_score: int = 85
    matched_skills: list[str] = Field(default_factory=lambda: ["Python", "FastAPI"])
    missing_skills: list[str] = Field(default_factory=list)
    llm_status: str = "APPROVED"
    llm_approved: bool = True
    llm_score: int = 90
    llm_reasoning: str = "Strong fit for Junior Python/React role."
    app_status: str = "NEW"
    notes: str = ""
    recruiter_linkedin_url: str = ""
    recruiter_connected: bool = False
    outreach_dm_md: str = ""


class SeedRequest(BaseModel):
    """Payload to reset and seed E2E state in one atomic call."""

    jobs: list[SeedJobSpec] = Field(default_factory=list)
    blacklisted_companies: list[str] = Field(default_factory=list)


def _default_e2e_profile() -> MasterProfile:
    return MasterProfile(
        identity=ProfileIdentity(
            full_name="E2E Candidate",
            email="candidate@example.com",
            location="Recife, PE, Brazil",
            linkedin_url="https://linkedin.com/in/e2e-candidate",
            github_url="https://github.com/e2e-candidate",
        ),
        default_summary="Software Engineer experienced in Python, FastAPI, React, and TypeScript.",
        experiences=[
            ExperienceEntry(
                id="exp_acme",
                company="Acme Corp",
                role="Junior Software Engineer",
                location="Remote",
                start_date="2024-01",
                end_date="Present",
                bullets=[
                    ExperienceBullet(
                        id="exp_acme_1",
                        text="Developed FastAPI microservices and React dashboards for internal operations.",
                        tags=["python", "fastapi", "react"],
                    )
                ],
            )
        ],
        academic_experiences=[
            ExperienceEntry(
                id="acad_ufpe",
                company="UFPE",
                role="Teaching Assistant",
                location="Recife, PE",
                start_date="2023-03",
                end_date="2023-12",
                bullets=[
                    ExperienceBullet(
                        id="acad_ufpe_1",
                        text="Assisted 35 students in Python algorithms and SQLite data modeling.",
                        tags=["python", "sqlite"],
                    )
                ],
            )
        ],
        education=[
            EducationEntry(
                institution="UFPE",
                degree="B.Sc. Computer Science",
                location="Recife, PE",
                start_date="2021",
                end_date="2025",
            )
        ],
        skill_groups=[
            SkillGroup(category="Backend", skills=["Python", "FastAPI", "PostgreSQL"]),
            SkillGroup(category="Frontend", skills=["React", "TypeScript"]),
        ],
    )


def _reset_and_seed(payload: SeedRequest, llm_state: FakeLlmState) -> dict[str, Any]:
    llm_state.reset()
    resumes_dir = E2E_DATA_DIR / "resumes"
    if resumes_dir.exists():
        shutil.rmtree(resumes_dir)

    engine = init_db(E2E_DATA_DIR / "job_search.db")
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)

    config = UserSearchConfig(blacklisted_companies=payload.blacklisted_companies)
    save_search_config(config)
    save_master_profile(_default_e2e_profile())

    created_ids: list[int] = []
    with Session(engine) as session:
        for index, spec in enumerate(payload.jobs):
            job_row = JobRow(
                url_hash=compute_url_hash(spec.url),
                canonical_key=compute_canonical_key(spec.company, spec.title, spec.work_model),
                external_id=f"e2e-{index + 1}",
                provider=spec.provider,
                title=spec.title,
                company=spec.company,
                location=spec.location,
                work_model=spec.work_model,
                seniority=spec.seniority,
                url=spec.url,
                description_md=spec.description_md,
            )
            job_row.evaluation = JobEvaluationRow(
                layer1_score=spec.layer1_score,
                matched_skills_json=json.dumps(spec.matched_skills),
                missing_skills_json=json.dumps(spec.missing_skills),
                llm_status=spec.llm_status,
                llm_approved=spec.llm_approved,
                llm_score=spec.llm_score,
                llm_reasoning=spec.llm_reasoning,
            )
            job_row.application = ApplicationRow(
                status=spec.app_status,
                notes=spec.notes,
                recruiter_linkedin_url=spec.recruiter_linkedin_url,
                recruiter_connected=spec.recruiter_connected,
                outreach_dm_md=spec.outreach_dm_md,
            )
            session.add(job_row)
            session.flush()
            created_ids.append(job_row.id)
        session.commit()

    return {"job_ids": created_ids, "data_dir": str(E2E_DATA_DIR)}


def build_e2e_app() -> Any:
    """Create the FastAPI app augmented with E2E reset/seed endpoints."""
    _, llm_state = start_fake_llm_server(host="127.0.0.1", port=18765)
    app = create_app()
    e2e_router = APIRouter(prefix="/__e2e__", tags=["e2e"])

    @e2e_router.post("/reset")
    def reset_e2e(payload: SeedRequest | None = None) -> dict[str, Any]:
        return _reset_and_seed(payload or SeedRequest(), llm_state)

    @e2e_router.get("/llm-requests")
    def get_llm_requests() -> dict[str, Any]:
        return {"count": len(llm_state.requests), "requests": llm_state.requests}

    app.router.routes[:] = [route for route in app.router.routes if getattr(route, "path", "") != "/{full_path:path}"]
    app.include_router(e2e_router)
    next(get_db_session()).close()
    _reset_and_seed(SeedRequest(), llm_state)
    return app


if __name__ == "__main__":
    e2e_app = build_e2e_app()
    uvicorn.run(e2e_app, host="127.0.0.1", port=18000, log_level="warning")
