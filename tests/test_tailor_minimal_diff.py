import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.api.main import create_app
from app.db import TailoredResumeRow, init_db, save_evaluation, upsert_scraped_jobs
from app.models.enums import SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.models.profile import SkillGroup
from app.tailor.models import BulletRewrite, TailoredDiff
from app.tailor.service import generate_tailored_diff, verify_tailored_diff
from tests.test_tailor_hybrid_scoring import sample_pt_profile


class TestTailorMinimalDiffAndDedup(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp_dir.name)
        self.profile = sample_pt_profile()

    def tearDown(self) -> None:
        self.tmp_dir.cleanup()

    def test_generate_diff_strips_noop_and_verifies_dedup(self) -> None:
        orig_bullet = self.profile.all_experience_bullets()["exp_motorola_1"]
        llm_payload = {
            "language": "pt",
            "headline": "Desenvolvedor Python",
            "tailored_summary": "Desenvolvedor Python e Django.",
            "selected_skill_groups": [{"category": "Backend", "skills": ["Python", "Django"]}],
            "selected_bullet_ids": ["exp_motorola_1", "exp_motorola_2"],
            "bullet_rewrites": {"exp_motorola_1": {"text": orig_bullet, "reason": "Identical no-op rewrite", "target_term": "Django"}},
            "jd_rubric": {
                "ats_keywords": ["Python", "Django"],
                "required_skills": ["Python"],
                "responsibilities": [{"topic": "APIs REST", "evidence_bullet_ids": ["exp_motorola_1"]}],
                "qualifications": [{"requirement": "Computação", "met": True}],
            },
            "missing_keywords_honest_note": [],
        }
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"choices": [{"message": {"content": json.dumps(llm_payload)}}]}
        mock_resp.raise_for_status.return_value = None

        with patch("app.llm.client.requests.post", return_value=mock_resp):
            generated, warnings = generate_tailored_diff(
                profile=self.profile,
                job_title="Dev Python",
                company="Um Telecom",
                description_md="Vaga requisitos experiência desenvolvimento com para Python Django",
            )

        self.assertEqual(generated.bullet_rewrites, {})
        self.assertEqual(warnings, [])

        redundant_diff = TailoredDiff(
            language="pt",
            selected_bullet_ids=["exp_motorola_1", "exp_motorola_2"],
            selected_skill_groups=[SkillGroup(category="Backend", skills=["Python", "Pytest"])],
            bullet_rewrites={
                "exp_motorola_1": BulletRewrite(
                    text="Desenvolver APIs RESTful escaláveis em Python e Django com Pytest.",
                    reason="Adicionar Pytest.",
                    target_term="Pytest",
                ),
                "exp_motorola_2": BulletRewrite(text="Implementar testes automatizados com Pytest.", reason="", target_term=""),
            },
        )
        dedup_warnings = verify_tailored_diff(self.profile, redundant_diff)
        self.assertEqual(len(dedup_warnings), 2)
        self.assertTrue(all(warn.warning_type == "redundant_rewrite" for warn in dedup_warnings))

    def test_jobs_detail_ignores_legacy_bullet_overrides_row(self) -> None:
        engine = init_db(self.tmp_path / "legacy_row.db")
        with Session(engine) as session:
            job_item = JobItem(
                job_id="702",
                provider="LinkedIn",
                titulo="Dev Python",
                empresa="LegacyCo",
                localizacao="Remote",
                senioridade=SeniorityEnum.JUNIOR,
                modelo_trabalho=WorkModelEnum.REMOTO,
                link="https://example.com/jobs/702",
                descricao_completa="Python APIs",
            )
            pairs = upsert_scraped_jobs(session, [job_item]).to_evaluate
            save_evaluation(session, pairs[0][0], pairs[0][1], llm_status="APPROVED")
            session.flush()
            session.add(
                TailoredResumeRow(
                    job_id=pairs[0][0].id,
                    base_profile_version="v1",
                    diff_json=json.dumps({"bullet_overrides": {"exp_motorola_1": "old"}}),
                    cover_letter_md="",
                    qa_answers_json="{}",
                    verification_warnings_json="[]",
                )
            )
            session.commit()
            job_db_id = pairs[0][0].id

        app = create_app()
        app.dependency_overrides[get_db_session] = lambda: (yield from [Session(engine)])
        client = TestClient(app)
        resp = client.get(f"/api/jobs/{job_db_id}")
        self.assertEqual(resp.status_code, 200)
        self.assertIsNone(resp.json()["tailored_resume"])

    def test_post_tailor_returns_five_ats_sections(self) -> None:
        engine = init_db(self.tmp_path / "post_tailor.db")
        with Session(engine) as session:
            job_item = JobItem(
                job_id="703",
                provider="LinkedIn",
                titulo="Dev Python",
                empresa="Um Telecom",
                localizacao="Recife",
                senioridade=SeniorityEnum.JUNIOR,
                modelo_trabalho=WorkModelEnum.HIBRIDO,
                link="https://example.com/jobs/703",
                descricao_completa="Vaga Python e Django com CI/CD.",
            )
            pairs = upsert_scraped_jobs(session, [job_item]).to_evaluate
            save_evaluation(session, pairs[0][0], pairs[0][1], llm_status="APPROVED")
            session.commit()
            job_db_id = pairs[0][0].id

        diff = TailoredDiff(
            language="pt",
            headline="Desenvolvedor Python",
            tailored_summary="Desenvolvedor Python e Django.",
            selected_bullet_ids=["exp_motorola_1", "exp_motorola_2"],
        )
        app = create_app()
        app.dependency_overrides[get_db_session] = lambda: (yield from [Session(engine)])
        client = TestClient(app)

        with (
            patch("app.api.routers.tailor.load_master_profile", return_value=self.profile),
            patch("app.api.routers.tailor.generate_tailored_diff", return_value=(diff, [])),
            patch("app.tailor.renderer.render_html_to_pdf", side_effect=lambda _html, path: path.write_bytes(b"%PDF-1.4\n")),
            patch("app.tailor.renderer.PdfReader") as mock_reader,
        ):
            mock_reader.return_value.pages = [MagicMock(), MagicMock()]
            response = client.post(f"/api/jobs/{job_db_id}/tailor", json={"include_cover_letter": False})

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["page_count"], 2)
        self.assertEqual(len(body["diff"]["ats_breakdown"]["sections"]), 5)
        self.assertEqual(
            [sec["label"] for sec in body["diff"]["ats_breakdown"]["sections"]],
            ["Keyword Match", "Skills Alignment", "Experience Relevance", "Qualifications Match", "Formatting & Readability"],
        )
