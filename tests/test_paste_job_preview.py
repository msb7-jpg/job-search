"""API tests for stateless Paste Job preview, advisory AI insights, and pre-extracted persistence."""

import json
import tempfile
import unittest
from collections.abc import Iterator
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.api.main import create_app
from app.db import init_db


class TestPasteJobPreviewApi(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "paste_preview.db"
        self.engine = init_db(self.db_path)

        app = create_app()

        def override_session() -> Iterator[Session]:
            with Session(self.engine) as session:
                yield session

        app.dependency_overrides[get_db_session] = override_session
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.engine.dispose()
        self.tmp_dir.cleanup()

    def test_preview_and_save_pasted_job_with_advisory_insights(self) -> None:
        extraction_payload = json.dumps(
            {
                "title": "Backend Engineer (Júnior)",
                "company": "Nexus",
                "location": "Brasil / América Latina",
                "work_model": "Remoto",
                "seniority": "Júnior",
                "application_email": "hiring@nexus.ai",
                "compensation_summary": "USD · 12-month international contract",
                "required_skills": ["Python", "PostgreSQL", "Rust"],
                "description_md": "Vaga internacional para Backend Engineer na Nexus com Python e PostgreSQL.",
            }
        )
        advisory_payload = json.dumps(
            {
                "score_llm": 84,
                "reasoning": "Ótima aderência em Python e PostgreSQL; Rust é desejável.",
                "matched_skills": ["Python", "PostgreSQL"],
                "missing_skills": ["Rust"],
            }
        )
        raw_text = (
            "Vaga internacional para Backend Engineer (Júnior) na Nexus. "
            "Remuneração em USD, contrato 12 meses. Envie CV para hiring@nexus.ai."
        )

        with (
            patch("app.llm.job_clipper.post_chat_completion", return_value=extraction_payload),
            patch("app.matchers.clip_insights.post_chat_completion", return_value=advisory_payload),
        ):
            preview_resp = self.client.post("/api/jobs/clip/preview", json={"url": "", "raw_text": raw_text})

        self.assertEqual(preview_resp.status_code, 200)
        preview = preview_resp.json()
        self.assertEqual(preview["title"], "Backend Engineer (Júnior)")
        self.assertEqual(preview["company"], "Nexus")
        self.assertEqual(preview["application_email"], "hiring@nexus.ai")
        self.assertEqual(preview["compensation_summary"], "USD · 12-month international contract")
        self.assertEqual(preview["llm_score"], 84)
        self.assertIn("Rust", preview["missing_skills"])

        # Preview must be stateless (zero DB writes)
        list_before = self.client.get("/api/jobs")
        self.assertEqual(list_before.json()["total"], 0)

        # Save using pre_extracted without calling LLM again
        with patch("app.llm.job_clipper.post_chat_completion", side_effect=AssertionError("LLM should not be called")):
            save_resp = self.client.post(
                "/api/jobs/clip",
                json={
                    "url": "",
                    "raw_text": raw_text,
                    "source": "web",
                    "initial_status": "SAVED",
                    "pre_extracted": preview,
                },
            )

        self.assertEqual(save_resp.status_code, 200)
        saved = save_resp.json()
        self.assertTrue(saved["created"])
        self.assertEqual(saved["application_status"], "SAVED")
        self.assertEqual(saved["application_email"], "hiring@nexus.ai")
        self.assertEqual(saved["compensation_summary"], "USD · 12-month international contract")
        self.assertEqual(saved["llm_score"], 84)
        self.assertIn("Rust", saved["missing_skills"])

        detail_resp = self.client.get(f"/api/jobs/{saved['job_id']}")
        self.assertEqual(detail_resp.status_code, 200)
        detail = detail_resp.json()
        self.assertEqual(detail["provider"], "ManualPaste")
        self.assertEqual(detail["application_email"], "hiring@nexus.ai")
        self.assertEqual(detail["compensation_summary"], "USD · 12-month international contract")
        self.assertIn("Rust", detail["evaluation"]["missing_skills"])

    def test_preview_marks_pending_when_advisory_llm_fails(self) -> None:
        extraction_payload = json.dumps(
            {
                "title": "Backend Engineer",
                "company": "FailClosedCo",
                "location": "Remote",
                "work_model": "Remoto",
                "seniority": "Júnior",
                "description_md": "Python FastAPI backend role.",
            }
        )
        raw_text = "Backend Engineer at FailClosedCo working remotely with Python and FastAPI."

        with (
            patch("app.llm.job_clipper.post_chat_completion", return_value=extraction_payload),
            patch("app.matchers.clip_insights.post_chat_completion", side_effect=RuntimeError("timeout")),
        ):
            preview_resp = self.client.post("/api/jobs/clip/preview", json={"url": "", "raw_text": raw_text})

        self.assertEqual(preview_resp.status_code, 200)
        preview = preview_resp.json()
        self.assertEqual(preview["llm_status"], "PENDING")
        self.assertFalse(preview["llm_approved"])
        self.assertEqual(preview["llm_score"], 0)

    def test_preview_ignores_stale_unrelated_raw_html(self) -> None:
        extraction_payload = json.dumps(
            {
                "title": "Backend Engineer (Júnior)",
                "company": "Nexus",
                "location": "Remoto (Brasil)",
                "work_model": "Remoto",
                "seniority": "Júnior",
                "description_md": "Vaga internacional para Backend Engineer na Nexus com Python e PostgreSQL.",
            }
        )
        advisory_payload = json.dumps(
            {
                "score_llm": 85,
                "reasoning": "Ótima aderência com Python e PostgreSQL.",
                "matched_skills": ["Python", "PostgreSQL"],
                "missing_skills": [],
            }
        )
        raw_text = "Vaga internacional para Backend Engineer na Nexus. Requisitos: Python, PostgreSQL, APIs REST."
        stale_html = "<div>LLM server unavailable while parsing clipped job: Connection refused on port 8765</div>"

        with (
            patch("app.llm.job_clipper.post_chat_completion", return_value=extraction_payload),
            patch("app.matchers.clip_insights.post_chat_completion", return_value=advisory_payload),
        ):
            preview_resp = self.client.post(
                "/api/jobs/clip/preview",
                json={"url": "", "raw_text": raw_text, "raw_html": stale_html},
            )

        self.assertEqual(preview_resp.status_code, 200)
        preview = preview_resp.json()
        self.assertNotIn("Connection refused", preview["description_md"])
        self.assertIn("Backend Engineer na Nexus", preview["description_md"])
