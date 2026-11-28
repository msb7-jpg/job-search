import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.api.main import create_app
from app.db import init_db, save_evaluation, upsert_scraped_jobs
from app.models.job import JobItem, SeniorityEnum, WorkModelEnum
from tests.test_tailor_hybrid_scoring import sample_pt_profile


def _parse_sse_frames(raw_text: str) -> list[tuple[str, dict]]:
    frames: list[tuple[str, dict]] = []
    for block in raw_text.strip().split("\n\n"):
        if not block.strip():
            continue
        event_name = "message"
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line[len("event:") :].strip()
            elif line.startswith("data:"):
                data_lines.append(line[len("data:") :].strip())
        if data_lines:
            frames.append((event_name, json.loads("\n".join(data_lines))))
    return frames


class TestTailorAndParseSse(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp_dir.name)
        self.profile = sample_pt_profile()

    def tearDown(self) -> None:
        self.tmp_dir.cleanup()

    def _create_job(self) -> tuple[TestClient, int]:
        engine = init_db(self.tmp_path / "sse.db")
        with Session(engine) as session:
            job_item = JobItem(
                job_id="901",
                provider="LinkedIn",
                titulo="Engenheiro Python",
                empresa="Acme",
                localizacao="Remoto",
                senioridade=SeniorityEnum.PLENO,
                modelo_trabalho=WorkModelEnum.REMOTO,
                link="https://example.com/jobs/901",
                descricao_completa="Python, Django e Docker.",
            )
            pairs = upsert_scraped_jobs(session, [job_item]).to_evaluate
            save_evaluation(session, pairs[0][0], pairs[0][1], llm_status="APPROVED")
            session.commit()
            job_db_id = pairs[0][0].id

        app = create_app()
        app.dependency_overrides[get_db_session] = lambda: (yield from [Session(engine)])
        return TestClient(app), job_db_id

    def test_tailor_stream_emits_ordered_stages_and_complete(self) -> None:
        client, job_db_id = self._create_job()
        fake_llm_json = json.dumps(
            {
                "language": "pt",
                "headline": "Engenheiro de Software Python & Django",
                "tailored_summary": "Desenvolvedor Python com experiência em Django e Docker.",
                "selected_skill_groups": [{"category": "Backend", "skills": ["Python", "Django", "Docker"]}],
                "selected_bullet_ids": ["exp_motorola_1", "exp_motorola_2"],
                "bullet_rewrites": {},
                "jd_rubric": {
                    "ats_keywords": ["Python", "Django", "Docker"],
                    "skill_alignments": [{"skill": "Python", "matched_by": ["Python"], "met": True}],
                    "responsibilities": [{"topic": "APIs REST", "evidence_bullet_ids": ["exp_motorola_1"], "evidence": "ok"}],
                    "qualifications": [{"requirement": "Graduação", "met": True, "evidence": "CESAR"}],
                    "readability_checks": [{"label": "Action-oriented bullets", "passed": True}],
                },
                "cover_letter_md": "",
                "missing_keywords_honest_note": [],
            }
        )

        with (
            patch("app.api.routers.tailor.load_master_profile", return_value=self.profile),
            patch("app.tailor.service.post_chat_completion", return_value=fake_llm_json),
            patch("app.tailor.renderer.render_html_to_pdf", side_effect=lambda _html, path: path.write_bytes(b"%PDF-1.4\n")),
            patch("app.tailor.renderer.PdfReader") as mock_reader,
        ):
            mock_reader.return_value.pages = [object()]
            response = client.post(f"/api/jobs/{job_db_id}/tailor/stream", json={"include_cover_letter": False})

        self.assertEqual(response.status_code, 200)
        self.assertIn("text/event-stream", response.headers["content-type"])
        frames = _parse_sse_frames(response.text)
        stage_keys = [payload["stage"] for event, payload in frames if event == "stage" and payload["status"] == "done"]
        self.assertEqual(
            stage_keys,
            ["reading_profile", "analyzing_jd", "matching_sections", "rewriting_diff", "rendering_pdf"],
        )
        complete_events = [payload for event, payload in frames if event == "complete"]
        self.assertEqual(len(complete_events), 1)
        self.assertEqual(complete_events[0]["job_id"], job_db_id)
        self.assertEqual(complete_events[0]["diff"]["headline"], "Engenheiro de Software Python & Django")

    def test_tailor_stream_emits_error_event_on_llm_failure(self) -> None:
        client, job_db_id = self._create_job()
        with (
            patch("app.api.routers.tailor.load_master_profile", return_value=self.profile),
            patch("app.tailor.service.post_chat_completion", side_effect=RuntimeError("LLM offline")),
        ):
            response = client.post(f"/api/jobs/{job_db_id}/tailor/stream", json={"include_cover_letter": False})

        self.assertEqual(response.status_code, 200)
        frames = _parse_sse_frames(response.text)
        error_events = [payload for event, payload in frames if event == "error"]
        self.assertEqual(len(error_events), 1)
        self.assertEqual(error_events[0]["status_code"], 400)
        self.assertIn("LLM offline", error_events[0]["detail"])

    def test_parse_stream_emits_stages_and_complete_and_error(self) -> None:
        client, _ = self._create_job()
        fake_parsed = json.dumps(
            {
                "profile": {
                    "version": "v1",
                    "identity": {"full_name": "Ana Silva", "headline": "Backend Dev"},
                    "default_summary": "Python developer.",
                    "experiences": [],
                    "academic_experiences": [],
                    "education": [],
                    "skill_groups": [{"category": "Backend", "skills": ["Python"]}],
                    "languages": [],
                    "qa_vault": {},
                },
                "suggested_primary_skill": "Python",
                "suggested_skills_map": {"python": "Python"},
                "suggested_scoring_rules": [],
                "suggested_queries_jobs": ["Python"],
                "suggested_queries_ats": ["Python"],
                "suggested_inhire_terms": ["python"],
            }
        )

        with patch("app.tailor.parser.post_chat_completion", return_value=fake_parsed):
            ok_resp = client.post("/api/profile/parse/stream", data={"raw_text": "Ana Silva - Python Developer"})

        self.assertEqual(ok_resp.status_code, 200)
        ok_frames = _parse_sse_frames(ok_resp.text)
        done_stages = [payload["stage"] for event, payload in ok_frames if event == "stage" and payload["status"] == "done"]
        self.assertEqual(done_stages, ["extracting_text", "structuring_profile", "validating_result"])
        complete_events = [payload for event, payload in ok_frames if event == "complete"]
        self.assertEqual(len(complete_events), 1)
        self.assertEqual(complete_events[0]["profile"]["identity"]["full_name"], "Ana Silva")

        empty_resp = client.post("/api/profile/parse/stream", data={"raw_text": "   "})
        self.assertEqual(empty_resp.status_code, 200)
        err_frames = _parse_sse_frames(empty_resp.text)
        error_events = [payload for event, payload in err_frames if event == "error"]
        self.assertEqual(len(error_events), 1)
        self.assertEqual(error_events[0]["status_code"], 400)
