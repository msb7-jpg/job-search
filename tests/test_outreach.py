"""Tests for recruiter outreach repository, LLM DM generation service, and FastAPI routes."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

import requests
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.api.main import create_app
from app.db import JobRow, init_db, save_evaluation, upsert_scraped_jobs
from app.models.enums import SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.models.match import LlmEvaluation, MatchLevelEnum, ProfileMatch, ResumeMatch
from app.models.profile import ExperienceBullet, ExperienceEntry, MasterProfile, ProfileIdentity, SkillGroup
from app.outreach.repository import save_outreach_dm, update_recruiter_info
from app.outreach.service import CONNECTION_NOTE_MAX_CHARS, extract_recruiter_name_from_url


def _sample_profile() -> MasterProfile:
    return MasterProfile(
        identity=ProfileIdentity(
            full_name="Jane Doe",
            headline="Python Backend Engineer",
            location="Remote",
            linkedin_url="https://www.linkedin.com/in/janedoe",
            github_url="https://github.com/janedoe",
        ),
        default_summary="Backend engineer focused on Python, FastAPI, and distributed APIs.",
        experiences=[
            ExperienceEntry(
                id="exp_acme",
                company="Acme",
                role="Software Engineer",
                start_date="2024",
                end_date="Present",
                bullets=[
                    ExperienceBullet(
                        id="exp_acme_1",
                        text="Built FastAPI microservices reducing response latency by 40%.",
                        tags=["python", "fastapi"],
                    )
                ],
            )
        ],
        skill_groups=[SkillGroup(category="Backend", skills=["Python", "FastAPI", "PostgreSQL"])],
    )


class TestRecruiterOutreach(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp_dir.name)
        self.db_path = self.tmp_path / "outreach_test.db"
        self.engine = init_db(self.db_path)

        with Session(self.engine) as session:
            item = JobItem(
                job_id="outreach-1",
                provider="LinkedIn",
                titulo="Backend Python Developer",
                empresa="Orbit Tech",
                localizacao="Remote",
                senioridade=SeniorityEnum.JUNIOR,
                modelo_trabalho=WorkModelEnum.REMOTO,
                link="https://example.com/jobs/outreach-1",
                descricao_completa="We are hiring a Python + FastAPI engineer to build reliable backend services.",
                match_curriculo=ResumeMatch(
                    perfil=ProfileMatch(
                        score_porcentagem=85,
                        nivel=MatchLevelEnum.EXCELENTE,
                        habilidades_compativeis=["Python", "FastAPI"],
                        total_habilidades_encontradas=2,
                    ),
                    avaliacao_llm=LlmEvaluation(
                        aprovado=True,
                        score_llm=90,
                        justificativa="Strong match.",
                        status="APPROVED",
                    ),
                ),
            )
            pairs = upsert_scraped_jobs(session, [item]).to_evaluate
            save_evaluation(session, pairs[0][0], pairs[0][1], llm_status="APPROVED")
            session.commit()
            self.job_id = pairs[0][0].id

        self.app = create_app()

        def _override_db():
            with Session(self.engine) as session:
                yield session

        self.app.dependency_overrides[get_db_session] = _override_db
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self.app.dependency_overrides.clear()
        self.tmp_dir.cleanup()

    def test_patch_recruiter_persists_and_surfaces_in_get_jobs(self) -> None:
        patch_resp = self.client.patch(
            f"/api/jobs/{self.job_id}/recruiter",
            json={
                "recruiter_linkedin_url": "  https://www.linkedin.com/in/recruiter-jane/  ",
                "recruiter_connected": True,
                "outreach_dm_md": "Hi! Excited about the Backend Python role at Orbit Tech.",
                "outreach_connection_md": "Hi Jane! Excited about the Python role at Orbit Tech.",
            },
        )
        self.assertEqual(patch_resp.status_code, 200)
        body = patch_resp.json()
        self.assertEqual(body["recruiter_linkedin_url"], "https://www.linkedin.com/in/recruiter-jane/")
        self.assertTrue(body["recruiter_connected"])
        self.assertEqual(body["outreach_dm_md"], "Hi! Excited about the Backend Python role at Orbit Tech.")
        self.assertEqual(body["outreach_connection_md"], "Hi Jane! Excited about the Python role at Orbit Tech.")

        # Partial update should keep untouched fields intact
        toggle_resp = self.client.patch(
            f"/api/jobs/{self.job_id}/recruiter",
            json={"recruiter_connected": False},
        )
        self.assertEqual(toggle_resp.status_code, 200)
        self.assertFalse(toggle_resp.json()["recruiter_connected"])
        self.assertEqual(
            toggle_resp.json()["recruiter_linkedin_url"],
            "https://www.linkedin.com/in/recruiter-jane/",
        )

        # GET /api/jobs returns recruiter fields on application
        list_resp = self.client.get("/api/jobs")
        self.assertEqual(list_resp.status_code, 200)
        listed_app = list_resp.json()["items"][0]["application"]
        self.assertEqual(listed_app["recruiter_linkedin_url"], "https://www.linkedin.com/in/recruiter-jane/")
        self.assertFalse(listed_app["recruiter_connected"])
        self.assertEqual(listed_app["outreach_dm_md"], "Hi! Excited about the Backend Python role at Orbit Tech.")

        # Unknown job returns 404
        missing_resp = self.client.patch(
            "/api/jobs/99999/recruiter",
            json={"recruiter_connected": True},
        )
        self.assertEqual(missing_resp.status_code, 404)

    def test_generate_outreach_dm_success_and_persistence(self) -> None:
        fake_response = MagicMock()
        fake_response.raise_for_status.return_value = None
        fake_response.json.return_value = {
            "choices": [
                {
                    "message": {
                        "content": (
                            "<think>Drafting concise DM</think>\n"
                            "Hi! I saw Orbit Tech is hiring a Backend Python Developer. "
                            "I build Python and FastAPI microservices and would love to connect."
                        )
                    }
                }
            ]
        }

        with (
            patch("app.outreach.service.load_master_profile", return_value=_sample_profile()),
            patch("app.llm.client.requests.post", return_value=fake_response) as mock_post,
        ):
            resp = self.client.post(
                f"/api/jobs/{self.job_id}/outreach-dm",
                json={
                    "message_type": "dm",
                    "recruiter_linkedin_url": "https://www.linkedin.com/in/maria-silva-1234abcd/",
                    "custom_instructions": "Mention I just applied and ask for a 15-minute chat.",
                },
            )

        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["job_id"], self.job_id)
        self.assertEqual(data["message_type"], "dm")
        self.assertEqual(data["recruiter_name"], "Maria")
        self.assertNotIn("<think>", data["outreach_dm_md"])
        self.assertIn("Orbit Tech", data["outreach_dm_md"])
        sent_payload = mock_post.call_args.kwargs["json"]
        self.assertIn("Maria", sent_payload["messages"][0]["content"])
        self.assertIn("15-minute chat", sent_payload["messages"][1]["content"])
        self.assertIn("https://github.com/janedoe", sent_payload["messages"][1]["content"])
        mock_post.assert_called_once()

        # Verify persisted DM and URL are returned by GET /api/jobs
        list_resp = self.client.get("/api/jobs")
        self.assertEqual(list_resp.status_code, 200)
        listed_app = list_resp.json()["items"][0]["application"]
        self.assertEqual(listed_app["outreach_dm_md"], data["outreach_dm_md"])
        self.assertEqual(listed_app["recruiter_linkedin_url"], "https://www.linkedin.com/in/maria-silva-1234abcd/")

    def test_generate_connection_note_caps_at_300_chars_and_preserves_dm(self) -> None:
        long_draft = "Hi Ana! " + ("Python FastAPI backend microservices experience at Orbit Tech. " * 10)
        fake_long = MagicMock()
        fake_long.raise_for_status.return_value = None
        fake_long.json.return_value = {"choices": [{"message": {"content": long_draft}}]}

        with (
            patch("app.outreach.service.load_master_profile", return_value=_sample_profile()),
            patch("app.llm.client.requests.post", side_effect=[fake_long, requests.ConnectionError("retry offline")]),
        ):
            resp = self.client.post(
                f"/api/jobs/{self.job_id}/outreach-dm",
                json={
                    "message_type": "connection",
                    "recruiter_linkedin_url": "https://br.linkedin.com/in/ana-costa-987654/",
                },
            )

        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["message_type"], "connection")
        self.assertEqual(data["recruiter_name"], "Ana")
        self.assertLessEqual(len(data["outreach_connection_md"]), CONNECTION_NOTE_MAX_CHARS)
        self.assertTrue(data["outreach_connection_md"].startswith("Hi Ana!"))

    def test_extract_recruiter_name_and_url_validation(self) -> None:
        self.assertEqual(extract_recruiter_name_from_url("https://www.linkedin.com/in/maria-silva-1234/"), "Maria")
        self.assertEqual(extract_recruiter_name_from_url("https://br.linkedin.com/in/jos%C3%A9-oliveira/"), "José")
        self.assertEqual(extract_recruiter_name_from_url("https://linkedin.com/in/recruiter-clara-hr/"), "Clara")
        self.assertIsNone(extract_recruiter_name_from_url("https://linkedin.com/in/123456789/"))

        missing_url_resp = self.client.post(f"/api/jobs/{self.job_id}/outreach-dm", json={"message_type": "connection"})
        self.assertEqual(missing_url_resp.status_code, 400)
        invalid_url_resp = self.client.post(
            f"/api/jobs/{self.job_id}/outreach-dm",
            json={"message_type": "dm", "recruiter_linkedin_url": "https://www.linkedin.com/company/orbit-tech"},
        )
        self.assertEqual(invalid_url_resp.status_code, 400)

    def test_generate_outreach_dm_fails_closed_on_empty_profile_or_llm_error(self) -> None:
        valid_payload = {"message_type": "dm", "recruiter_linkedin_url": "https://www.linkedin.com/in/maria-silva/"}
        with patch("app.outreach.service.load_master_profile", return_value=MasterProfile()):
            empty_resp = self.client.post(f"/api/jobs/{self.job_id}/outreach-dm", json=valid_payload)
        self.assertEqual(empty_resp.status_code, 400)
        self.assertIn("MasterProfile", empty_resp.json()["detail"])

        with (
            patch("app.outreach.service.load_master_profile", return_value=_sample_profile()),
            patch("app.llm.client.requests.post", side_effect=requests.ConnectionError("LLM offline")),
        ):
            llm_err_resp = self.client.post(f"/api/jobs/{self.job_id}/outreach-dm", json=valid_payload)
        self.assertEqual(llm_err_resp.status_code, 502)
        self.assertIn("LLM", llm_err_resp.json()["detail"])

        # Empty LLM response also fails closed
        blank_response = MagicMock()
        blank_response.raise_for_status.return_value = None
        blank_response.json.return_value = {"choices": [{"message": {"content": "   "}}]}
        with (
            patch("app.outreach.service.load_master_profile", return_value=_sample_profile()),
            patch("app.llm.client.requests.post", return_value=blank_response),
        ):
            blank_resp = self.client.post(f"/api/jobs/{self.job_id}/outreach-dm", json=valid_payload)
        self.assertEqual(blank_resp.status_code, 502)

        # Missing job returns 404
        missing_resp = self.client.post("/api/jobs/99999/outreach-dm", json=valid_payload)
        self.assertEqual(missing_resp.status_code, 404)

    def test_repository_creates_application_when_missing(self) -> None:
        with Session(self.engine) as session:
            orphan_job = JobRow(
                url_hash="deadbeef12345678",
                canonical_key="cafebabe12345678",
                external_id="orphan-1",
                provider="Gupy",
                title="Software Engineer",
                company="Delta Labs",
                location="Remote",
                work_model="Remoto",
                seniority="Júnior",
                url="https://example.com/jobs/orphan-1",
                description_md="Python role",
            )
            session.add(orphan_job)
            session.commit()
            orphan_id = orphan_job.id

            updated = update_recruiter_info(
                session,
                job_id=orphan_id,
                recruiter_linkedin_url="https://linkedin.com/in/delta-recruiter",
                recruiter_connected=True,
            )
            self.assertIsNotNone(updated)
            assert updated is not None
            self.assertEqual(updated.recruiter_linkedin_url, "https://linkedin.com/in/delta-recruiter")
            self.assertTrue(updated.recruiter_connected)

            saved = save_outreach_dm(session, job_id=orphan_id, dm_text="Hello from Jane!")
            self.assertIsNotNone(saved)
            assert saved is not None
            self.assertEqual(saved.outreach_dm_md, "Hello from Jane!")
