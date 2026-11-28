"""Regression unit tests for semantic QA fixes."""

from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_settings
from app.api.main import create_app
from app.core.config import Settings
from app.db import ApplicationRow, JobEvaluationRow, JobRow, init_db
from app.models.profile import ExperienceBullet, ExperienceEntry, MasterProfile, save_master_profile
from app.tailor.models import TailoredDiff


def test_tailor_keeps_new_job_in_inbox_and_promotes_saved_to_tailoring(tmp_path: Path) -> None:
    """Bug #8: tailoring a NEW job keeps it NEW in Inbox; tailoring a SAVED job promotes to TAILORING."""
    db_path = tmp_path / "test.db"
    profile_path = tmp_path / "master_profile.json"
    engine = init_db(db_path)

    with Session(engine) as session:
        new_job = JobRow(
            url_hash="new-hash-1",
            canonical_key="new-canon-1",
            external_id="1",
            provider="linkedin",
            title="Junior Python Dev",
            company="InboxCo",
            location="Remote",
            work_model="Remoto",
            seniority="Júnior",
            url="https://example.com/new-1",
            description_md="Python FastAPI",
        )
        new_job.evaluation = JobEvaluationRow(llm_status="APPROVED", llm_approved=True, llm_score=90)
        new_job.application = ApplicationRow(status="NEW")

        saved_job = JobRow(
            url_hash="saved-hash-2",
            canonical_key="saved-canon-2",
            external_id="2",
            provider="linkedin",
            title="Junior React Dev",
            company="SavedCo",
            location="Remote",
            work_model="Remoto",
            seniority="Júnior",
            url="https://example.com/saved-2",
            description_md="React TypeScript",
        )
        saved_job.evaluation = JobEvaluationRow(llm_status="APPROVED", llm_approved=True, llm_score=90)
        saved_job.application = ApplicationRow(status="SAVED")

        session.add_all([new_job, saved_job])
        session.commit()
        new_id = new_job.id
        saved_id = saved_job.id

    profile = MasterProfile(
        default_summary="Python and React Engineer",
        experiences=[
            ExperienceEntry(
                id="exp_1",
                company="Acme",
                role="Dev",
                bullets=[ExperienceBullet(id="exp_1_1", text="Built FastAPI and React apps.")],
            )
        ],
    )
    save_master_profile(profile, profile_path)

    def _override_db():
        with Session(engine) as session:
            yield session

    test_settings = Settings(database_path=db_path, data_dir=tmp_path)
    app = create_app()
    app.dependency_overrides[get_db_session] = _override_db
    app.dependency_overrides[get_settings] = lambda: test_settings

    fake_diff = TailoredDiff(
        language="en",
        headline="Junior Engineer",
        tailored_summary="Python and React Engineer",
        selected_bullet_ids=["exp_1_1"],
    )

    with (
        patch("app.api.routers.tailor.load_master_profile", return_value=profile),
        patch("app.api.routers.tailor.generate_tailored_diff", return_value=(fake_diff, [])),
        patch(
            "app.api.routers.tailor.render_tailored_resume_pdf",
            return_value=(tmp_path / "resume.pdf", 1, None),
        ),
    ):
        client = TestClient(app)
        res_new = client.post(f"/api/jobs/{new_id}/tailor", json={"include_cover_letter": False})
        res_saved = client.post(f"/api/jobs/{saved_id}/tailor", json={"include_cover_letter": False})

        assert res_new.status_code == 200
        assert res_saved.status_code == 200

        detail_new = client.get(f"/api/jobs/{new_id}").json()
        detail_saved = client.get(f"/api/jobs/{saved_id}").json()
        assert detail_new["application"]["status"] == "NEW"
        assert detail_saved["application"]["status"] == "TAILORING"
        assert detail_new["has_tailored_resume"] is True
        assert detail_saved["has_tailored_resume"] is True

        listed = client.get("/api/jobs").json()["items"]
        assert all(item["has_tailored_resume"] is True for item in listed)
