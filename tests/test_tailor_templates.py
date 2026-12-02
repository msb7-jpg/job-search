import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from pypdf import PdfWriter
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.api.main import create_app
from app.core.user_config import UserSearchConfig, load_search_config, save_search_config
from app.db import init_db, save_evaluation, upsert_scraped_jobs
from app.models.enums import SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.models.match import LlmEvaluation, MatchLevelEnum, ProfileMatch, ResumeMatch
from app.models.profile import (
    EducationEntry,
    ExperienceBullet,
    ExperienceEntry,
    LanguageEntry,
    MasterProfile,
    ProfileIdentity,
    ProjectEntry,
    SkillGroup,
)
from app.tailor.models import TailoredDiff
from app.tailor.renderer import render_tailored_resume_pdf
from app.tailor.template_registry import (
    DEFAULT_RESUME_TEMPLATE_ID,
    get_resume_template,
    list_resume_templates,
    resolve_page_size_css,
)


def _write_single_page_pdf(path: Path) -> None:
    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as handle:
        writer.write(handle)


class TestResumeTemplatesAndSettings(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp_dir.name)
        self.db_path = self.tmp_path / "test_templates.db"
        self.engine = init_db(self.db_path)

        self.profile = MasterProfile(
            identity=ProfileIdentity(
                full_name="Grace Hopper",
                headline="Systems Software Engineer",
                email="grace@example.com",
                phone="+55 81 99999-0000",
                location="Recife, PE",
                linkedin_url="https://www.linkedin.com/in/gracehopper/",
                github_url="https://github.com/gracehopper",
            ),
            default_summary="Software engineer building resilient Python backends and developer tools.",
            experiences=[
                ExperienceEntry(
                    id="exp_navy",
                    company="Compiler Labs",
                    role="Backend Software Engineer",
                    location="Remote",
                    start_date="Jan 2024",
                    end_date="Present",
                    bullets=[
                        ExperienceBullet(id="exp_navy_1", text="Engineered Python services reducing p95 latency by 35%.", tags=["python"])
                    ],
                )
            ],
            academic_experiences=[
                ExperienceEntry(
                    id="acad_lab",
                    company="UFPE — CIn",
                    role="Teaching Assistant — Algorithms",
                    location="Recife, PE",
                    start_date="2023",
                    end_date="2024",
                    bullets=[ExperienceBullet(id="acad_lab_1", text="Mentored 50 students in data structures.", tags=["algorithms"])],
                )
            ],
            projects=[
                ProjectEntry(
                    id="proj_ats_cli",
                    name="ATS Resume CLI",
                    tech_stack=["Python"],
                    bullets=[ExperienceBullet(id="proj_ats_cli_1", text="Generated ATS-safe PDFs.")],
                ),
            ],
            education=[
                EducationEntry(
                    institution="Federal University of Pernambuco (UFPE)",
                    degree="B.Sc. in Computer Science",
                    location="Recife, PE",
                    start_date="2021",
                    end_date="2025",
                )
            ],
            skill_groups=[SkillGroup(category="Languages & Frameworks", skills=["Python", "FastAPI", "TypeScript"])],
            languages=[LanguageEntry(language="English", proficiency="Fluent")],
        )

        with Session(self.engine) as session:
            item = JobItem(
                job_id="tpl-101",
                provider="LinkedIn",
                titulo="Backend Python Engineer",
                empresa="TemplateCorp",
                localizacao="Remote",
                senioridade=SeniorityEnum.JUNIOR,
                modelo_trabalho=WorkModelEnum.REMOTO,
                link="https://example.com/jobs/tpl-101",
                descricao_completa="Looking for a Python and FastAPI backend engineer.",
                match_curriculo=ResumeMatch(
                    perfil=ProfileMatch(
                        score_porcentagem=90,
                        nivel=MatchLevelEnum.EXCELENTE,
                        habilidades_compativeis=["Python", "FastAPI"],
                        total_habilidades_encontradas=2,
                    ),
                    avaliacao_llm=LlmEvaluation(aprovado=True, score_llm=92, justificativa="Strong match.", status="APPROVED"),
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

    def test_template_registry_defaults_and_validation(self) -> None:
        templates = list_resume_templates()
        template_ids = [item.id for item in templates]
        self.assertEqual(template_ids, ["jakes", "modern"])
        self.assertEqual(get_resume_template(None).id, DEFAULT_RESUME_TEMPLATE_ID)
        self.assertEqual(get_resume_template("modern").template_file, "modern.html.j2")
        self.assertEqual(resolve_page_size_css("a4"), "A4")
        self.assertEqual(resolve_page_size_css("letter"), "letter")

        with self.assertRaises(ValueError):
            get_resume_template("nonexistent")
        with self.assertRaises(ValueError):
            resolve_page_size_css("tabloid")

    def test_jakes_template_default_structure_and_page_size(self) -> None:
        captured: list[str] = []

        def _capture(html_content: str, pdf_path: Path) -> Path:
            captured.append(html_content)
            _write_single_page_pdf(pdf_path)
            return pdf_path

        diff = TailoredDiff(
            language="en",
            headline="Backend Software Engineer",
            tailored_summary="Backend engineer specializing in Python and FastAPI.",
            selected_bullet_ids=["exp_navy_1", "acad_lab_1"],
        )

        with patch("app.tailor.renderer.render_html_to_pdf", side_effect=_capture):
            render_tailored_resume_pdf(
                job_id=501,
                profile=self.profile,
                diff=diff,
                output_dir=self.tmp_path,
                page_size="letter",
            )

        self.assertEqual(len(captured), 1)
        rendered_html = captured[0]
        self.assertIn("size: letter;", rendered_html)
        self.assertIn("Latin Modern Roman", rendered_html)
        self.assertIn("linkedin.com/in/gracehopper", rendered_html)
        self.assertIn("mailto:grace@example.com", rendered_html)
        # Verify section ordering: Summary -> Experience -> Academic -> Education -> Technical Skills -> Languages
        positions = [
            rendered_html.index("<h2>Summary</h2>"),
            rendered_html.index("<h2>Experience</h2>"),
            rendered_html.index("<h2>Academic Experience & Teaching</h2>"),
            rendered_html.index("<h2>Education</h2>"),
            rendered_html.index("<h2>Technical Skills</h2>"),
            rendered_html.index("<h2>Languages</h2>"),
        ]
        self.assertEqual(positions, sorted(positions))

    def test_modern_template_renders_emerald_variant_with_a4(self) -> None:
        captured: list[str] = []

        def _capture(html_content: str, pdf_path: Path) -> Path:
            captured.append(html_content)
            _write_single_page_pdf(pdf_path)
            return pdf_path

        diff = TailoredDiff(
            language="en",
            headline="Backend Engineer",
            tailored_summary="Python developer.",
            selected_bullet_ids=["exp_navy_1"],
        )

        with patch("app.tailor.renderer.render_html_to_pdf", side_effect=_capture):
            render_tailored_resume_pdf(
                job_id=502,
                profile=self.profile,
                diff=diff,
                output_dir=self.tmp_path,
                template_id="modern",
                page_size="a4",
            )

        self.assertEqual(len(captured), 1)
        self.assertIn("size: A4;", captured[0])
        self.assertIn("#059669", captured[0])

    def test_api_templates_endpoint_and_template_switch_persistence(self) -> None:
        resp = self.client.get("/api/tailor/templates")
        self.assertEqual(resp.status_code, 200)
        items = resp.json()
        self.assertEqual(len(items), 2)
        self.assertEqual(items[0]["id"], "jakes")
        self.assertTrue(items[0]["is_default"])

        cfg_path = self.tmp_path / "search_config.json"
        save_search_config(UserSearchConfig(default_resume_template="jakes", resume_page_size="letter"), cfg_path)
        diff = TailoredDiff(
            language="en",
            headline="Backend Python Engineer",
            tailored_summary="Python and FastAPI engineer.",
            selected_bullet_ids=["exp_navy_1"],
        )

        def _fake_render(
            job_id: int,
            profile: MasterProfile,
            diff: TailoredDiff,
            output_dir: Path = self.tmp_path,
            template_id: str | None = None,
            page_size: str = "a4",
        ):
            pdf_file = self.tmp_path / f"resume_job_{job_id}_{template_id}_{page_size}.pdf"
            _write_single_page_pdf(pdf_file)
            return pdf_file, 1, None

        with (
            patch("app.api.routers.tailor.load_search_config", return_value=load_search_config(cfg_path)),
            patch("app.api.routers.tailor.load_master_profile", return_value=self.profile),
            patch("app.api.tailor_flow.generate_tailored_diff", return_value=(diff, [])),
            patch("app.api.routers.tailor.render_tailored_resume_pdf", side_effect=_fake_render),
        ):
            post_resp = self.client.post(f"/api/jobs/{self.job_id}/tailor", json={"include_cover_letter": False})
            self.assertEqual(post_resp.status_code, 200)
            self.assertEqual(post_resp.json()["template_id"], "jakes")

            patch_resp = self.client.patch(
                f"/api/jobs/{self.job_id}/tailor",
                json={"diff": diff.model_dump(mode="json"), "cover_letter_md": "", "template_id": "modern"},
            )
            self.assertEqual(patch_resp.status_code, 200)
            self.assertEqual(patch_resp.json()["template_id"], "modern")

            bad_resp = self.client.patch(
                f"/api/jobs/{self.job_id}/tailor",
                json={"diff": diff.model_dump(mode="json"), "cover_letter_md": "", "template_id": "unknown_tpl"},
            )
            self.assertEqual(bad_resp.status_code, 400)

        detail_resp = self.client.get(f"/api/jobs/{self.job_id}")
        self.assertEqual(detail_resp.status_code, 200)
        self.assertEqual(detail_resp.json()["tailored_resume"]["template_id"], "modern")

    def test_config_endpoint_validates_resume_defaults(self) -> None:
        cfg_path = self.tmp_path / "search_config.json"
        payload = UserSearchConfig(default_resume_template="modern", resume_page_size="letter").model_dump(mode="json")

        with patch("app.api.routers.config.save_search_config", side_effect=lambda cfg: save_search_config(cfg, cfg_path)):
            ok_resp = self.client.put("/api/config", json=payload)
            self.assertEqual(ok_resp.status_code, 200)
            self.assertEqual(ok_resp.json()["default_resume_template"], "modern")
            self.assertEqual(ok_resp.json()["resume_page_size"], "letter")

        bad_payload = dict(payload, default_resume_template="invalid_tpl")
        bad_resp = self.client.put("/api/config", json=bad_payload)
        self.assertEqual(bad_resp.status_code, 400)
