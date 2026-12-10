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


class TestClipJobApi(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "clip_api.db"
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

    def test_clip_job_parses_and_surfaces_in_inbox(self) -> None:
        llm_payload = json.dumps(
            {
                "title": "Forward Deployed Engineer (Python + React)",
                "company": "Acme AI",
                "location": "Remote (LATAM)",
                "work_model": "Remoto",
                "seniority": "Júnior",
                "description_md": "Build Python FastAPI APIs and React TypeScript apps for enterprise customers.",
            }
        )
        advisory_payload = json.dumps(
            {
                "score_llm": 88,
                "reasoning": "Strong Python/FastAPI and React/TypeScript alignment.",
                "matched_skills": ["Python", "FastAPI", "React", "TypeScript"],
                "missing_skills": ["Kubernetes"],
            }
        )
        raw_text = "Title: Forward Deployed Engineer\nCompany: Acme AI\nWe need Python, FastAPI, React, TypeScript."
        url = "https://www.linkedin.com/jobs/view/4495055650/?utm_source=test"

        with (
            patch("app.llm.job_clipper.post_chat_completion", return_value=llm_payload),
            patch("app.matchers.clip_insights.post_chat_completion", return_value=advisory_payload),
        ):
            first_resp = self.client.post("/api/jobs/clip", json={"url": url, "raw_text": raw_text})
            second_resp = self.client.post("/api/jobs/clip", json={"url": url, "raw_text": raw_text})

        self.assertEqual(first_resp.status_code, 200)
        first_body = first_resp.json()
        self.assertTrue(first_body["created"])
        self.assertEqual(first_body["title"], "Forward Deployed Engineer (Python + React)")
        self.assertEqual(first_body["company"], "Acme AI")
        self.assertEqual(first_body["work_model"], "Remoto")
        self.assertEqual(first_body["seniority"], "Júnior")
        self.assertEqual(first_body["application_status"], "NEW")
        self.assertEqual(first_body["llm_status"], "APPROVED")

        self.assertEqual(second_resp.status_code, 200)
        second_body = second_resp.json()
        self.assertFalse(second_body["created"])
        self.assertEqual(second_body["job_id"], first_body["job_id"])

        inbox_resp = self.client.get("/api/jobs?status=NEW&llm_status=APPROVED")
        self.assertEqual(inbox_resp.status_code, 200)
        items = inbox_resp.json()["items"]
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["id"], first_body["job_id"])
        self.assertEqual(items[0]["provider"], "ChromeClipper")

    def test_clip_without_url_avoids_hash_collisions(self) -> None:
        first_llm = json.dumps(
            {
                "title": "Junior Python Developer",
                "company": "Alpha Labs",
                "location": "Remote",
                "work_model": "Remote",
                "seniority": "Junior",
                "description_md": "Python FastAPI role at Alpha Labs.",
            }
        )
        second_llm = json.dumps(
            {
                "title": "Fullstack TypeScript Engineer",
                "company": "Beta Systems",
                "location": "Remote",
                "work_model": "Remote",
                "seniority": "Junior",
                "description_md": "React and Node.js role at Beta Systems.",
            }
        )

        advisory_payload = json.dumps(
            {
                "score_llm": 80,
                "reasoning": "Good match.",
                "matched_skills": ["Python"],
                "missing_skills": [],
            }
        )
        with (
            patch("app.llm.job_clipper.post_chat_completion", side_effect=[first_llm, second_llm]),
            patch("app.matchers.clip_insights.post_chat_completion", return_value=advisory_payload),
        ):
            resp_one = self.client.post(
                "/api/jobs/clip",
                json={"url": "", "raw_text": "Hiring Junior Python Developer at Alpha Labs for FastAPI backend work."},
            )
            resp_two = self.client.post(
                "/api/jobs/clip",
                json={"url": "", "raw_text": "Hiring Fullstack TypeScript Engineer at Beta Systems for React work."},
            )

        self.assertEqual(resp_one.status_code, 200)
        self.assertEqual(resp_two.status_code, 200)
        self.assertNotEqual(resp_one.json()["job_id"], resp_two.json()["job_id"])
        self.assertTrue(resp_one.json()["url"].startswith("clip://"))
        self.assertTrue(resp_two.json()["url"].startswith("clip://"))

    def test_clip_fails_closed_when_llm_unavailable_or_invalid(self) -> None:
        raw_text = "Junior Software Engineer role working with Python and React remotely."

        with patch("app.llm.job_clipper.post_chat_completion", side_effect=RuntimeError("connection refused")):
            offline_resp = self.client.post("/api/jobs/clip", json={"url": "", "raw_text": raw_text})
        self.assertEqual(offline_resp.status_code, 502)

        with patch("app.llm.job_clipper.post_chat_completion", return_value="not valid json"):
            invalid_resp = self.client.post("/api/jobs/clip", json={"url": "", "raw_text": raw_text})
        self.assertEqual(invalid_resp.status_code, 502)

    def test_clip_preserves_rich_html_formatting_over_llm_summary(self) -> None:
        llm_payload = json.dumps(
            {
                "title": "Software Engineer",
                "company": "FormatCo",
                "location": "Remote",
                "work_model": "Remoto",
                "seniority": "Júnior",
                "description_md": "Shortened LLM summary without bullets.",
            }
        )
        raw_html = (
            "<h2>About the role</h2>"
            "<p>Build <strong>Python</strong> services.</p>"
            "<ul><li>FastAPI &amp; SQLite</li><li>React TypeScript</li></ul>"
        )
        raw_text = "About the role Build Python services FastAPI SQLite React TypeScript"

        advisory_payload = json.dumps(
            {
                "score_llm": 82,
                "reasoning": "Solid backend/frontend fit.",
                "matched_skills": ["Python", "FastAPI"],
                "missing_skills": [],
            }
        )
        with (
            patch("app.llm.job_clipper.post_chat_completion", return_value=llm_payload),
            patch("app.matchers.clip_insights.post_chat_completion", return_value=advisory_payload),
        ):
            clip_resp = self.client.post(
                "/api/jobs/clip",
                json={"url": "https://example.com/jobs/format-co", "raw_text": raw_text, "raw_html": raw_html},
            )

        self.assertEqual(clip_resp.status_code, 200)
        job_id = clip_resp.json()["job_id"]
        detail_resp = self.client.get(f"/api/jobs/{job_id}")
        self.assertEqual(detail_resp.status_code, 200)
        description_md = detail_resp.json()["description_md"]
        self.assertIn("## About the role", description_md)
        self.assertIn("**Python**", description_md)
        self.assertIn("- FastAPI & SQLite", description_md)
        self.assertIn("- React TypeScript", description_md)

    def test_cors_allows_chrome_extension_origin(self) -> None:
        response = self.client.options(
            "/api/jobs/clip",
            headers={
                "Origin": "chrome-extension://abcdefghijklmnop",
                "Access-Control-Request-Method": "POST",
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers.get("access-control-allow-origin"), "chrome-extension://abcdefghijklmnop")
