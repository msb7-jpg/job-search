import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from pypdf import PdfWriter
from pypdf.annotations import Link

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
from app.tailor.models import BulletRewrite, TailoredDiff
from app.tailor.parser import extract_text_from_upload, parse_resume_with_llm
from app.tailor.renderer import render_tailored_resume_pdf
from app.tailor.service import verify_tailored_diff


def _write_blank_pdf(path: Path, page_count: int) -> None:
    writer = PdfWriter()
    for _ in range(page_count):
        writer.add_blank_page(width=595, height=842)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as file_handle:
        writer.write(file_handle)


class TestTailorStudioV2(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp_dir.name)
        self.profile = MasterProfile(
            identity=ProfileIdentity(
                full_name="Ada Lovelace",
                headline="Full-Stack Software Engineer",
                email="ada@example.com",
                location="Recife, PE",
                linkedin_url="https://linkedin.com/in/ada",
            ),
            default_summary="Software engineer building Python APIs and TypeScript frontends.",
            experiences=[
                ExperienceEntry(
                    id="exp_acme",
                    company="Acme Tech",
                    role="Backend Engineer",
                    start_date="2024",
                    end_date="Present",
                    bullets=[
                        ExperienceBullet(
                            id="exp_acme_1",
                            text="Built Python and FastAPI microservices reducing query latency by 40%.",
                            tags=["python", "fastapi"],
                        )
                    ],
                )
            ],
            academic_experiences=[
                ExperienceEntry(
                    id="acad_cin",
                    company="UFPE — CIn",
                    role="Monitoria de Algoritmos e Estruturas de Dados",
                    start_date="2023",
                    end_date="2024",
                    bullets=[
                        ExperienceBullet(
                            id="acad_cin_1",
                            text="Mentored 60 undergraduate students in Python algorithms and SQL optimization.",
                            tags=["python", "algorithms", "sql"],
                        )
                    ],
                )
            ],
            education=[EducationEntry(institution="UFPE", degree="B.Sc. in Computer Science", start_date="2021", end_date="2025")],
            skill_groups=[
                SkillGroup(category="Backend", skills=["Python", "FastAPI", "SQL", "Docker"]),
                SkillGroup(category="Frontend", skills=["TypeScript", "React"]),
            ],
            languages=[LanguageEntry(language="English", proficiency="Fluent")],
        )

    def tearDown(self) -> None:
        self.tmp_dir.cleanup()

    def test_academic_experiences_default_empty_and_verified(self) -> None:
        minimal = MasterProfile.model_validate({"version": "v1"})
        self.assertEqual(minimal.academic_experiences, [])

        diff_valid = TailoredDiff(
            language="en",
            headline="Python Software Engineer",
            tailored_summary="Python and FastAPI engineer with teaching experience in algorithms and SQL.",
            selected_bullet_ids=["exp_acme_1", "acad_cin_1"],
            bullet_rewrites={
                "exp_acme_1": BulletRewrite(
                    text="Engineered Python and FastAPI services cutting query latency by 40%.",
                    reason="Service ownership",
                    target_term="services",
                ),
                "acad_cin_1": BulletRewrite(
                    text="Guided 60 undergraduate students in Python algorithms and SQL query tuning.",
                    reason="Query tuning",
                    target_term="query tuning",
                ),
            },
        )
        warnings = verify_tailored_diff(self.profile, diff_valid)
        self.assertEqual(warnings, [])

        diff_hallucinated = TailoredDiff(
            selected_bullet_ids=["acad_cin_1"],
            bullet_rewrites={
                "acad_cin_1": BulletRewrite(
                    text="Guided 120 undergraduate students in Python algorithms.", reason="Scale", target_term="mentoring"
                )
            },
        )
        hallucinated_warnings = verify_tailored_diff(self.profile, diff_hallucinated)
        self.assertEqual(len(hallucinated_warnings), 1)
        self.assertEqual(hallucinated_warnings[0].warning_type, "new_number")

    def test_parse_resume_extracts_academic_experiences_with_stable_ids(self) -> None:
        mock_payload = {
            "profile": {
                "version": "v1",
                "identity": {"full_name": "Ada Lovelace", "headline": "Software Engineer"},
                "default_summary": "Engineer and CS teaching assistant.",
                "experiences": [
                    {
                        "id": "",
                        "company": "Acme",
                        "role": "Developer",
                        "bullets": [{"id": "", "text": "Built REST APIs in Python."}],
                    }
                ],
                "academic_experiences": [
                    {
                        "id": "",
                        "company": "UFPE CIn",
                        "role": "Monitoria de Algoritmos",
                        "bullets": [
                            {"id": "", "text": "Assisted 40 students in Python data structures."},
                            {"id": "", "text": "Graded weekly lab assignments and held office hours."},
                        ],
                    }
                ],
                "education": [{"institution": "UFPE", "degree": "Computer Science"}],
                "skill_groups": [{"category": "Backend", "skills": ["Python"]}],
                "languages": [],
            },
            "suggested_primary_skill": "Python",
        }
        mock_response = MagicMock()
        mock_response.json.return_value = {"choices": [{"message": {"content": json.dumps(mock_payload)}}]}
        mock_response.raise_for_status.return_value = None

        with patch("app.llm.client.requests.post", return_value=mock_response):
            parsed = parse_resume_with_llm("Ada Lovelace — UFPE Monitoria de Algoritmos")

        self.assertEqual(len(parsed.profile.academic_experiences), 1)
        academic = parsed.profile.academic_experiences[0]
        self.assertTrue(academic.id.startswith("acad_"))
        bullet_ids = [bullet.id for bullet in academic.bullets]
        self.assertEqual(len(set(bullet_ids)), 2)
        self.assertIn("Monitoria", parsed.profile.to_llm_summary_text())

    def test_parse_resume_extracts_projects_and_pdf_annot_links(self) -> None:
        writer = PdfWriter()
        writer.add_blank_page(width=612, height=792)
        writer.add_annotation(
            page_number=0,
            annotation=Link(rect=(50, 700, 200, 720), url="https://github.com/ada/compiler-viz"),
        )
        pdf_buf = io.BytesIO()
        writer.write(pdf_buf)
        extracted = extract_text_from_upload("resume.pdf", pdf_buf.getvalue())
        self.assertIn("[Extracted Links]", extracted)
        self.assertIn("https://github.com/ada/compiler-viz", extracted)

        project_profile = MasterProfile(
            projects=[
                ProjectEntry(
                    id="proj_compiler_viz",
                    name="Compiler Viz",
                    tech_stack=["Python", "React"],
                    url="https://github.com/ada/compiler-viz",
                    bullets=[ExperienceBullet(id="proj_compiler_viz_1", text="Built AST visualizer.")],
                )
            ]
        )
        self.assertIn("proj_compiler_viz_1", project_profile.all_experience_bullets())
        self.assertIn("[Projeto] Compiler Viz", project_profile.to_llm_summary_text())

        mock_payload = {
            "profile": {
                "version": "v1",
                "identity": {"full_name": "Ada Lovelace"},
                "projects": [
                    {
                        "id": "",
                        "name": "Compiler Viz",
                        "tech_stack": ["Python", "React"],
                        "url": "https://github.com/ada/compiler-viz",
                        "bullets": [{"id": "", "text": "Built interactive AST visualizer."}],
                    }
                ],
            }
        }
        mock_response = MagicMock()
        mock_response.json.return_value = {"choices": [{"message": {"content": json.dumps(mock_payload)}}]}
        mock_response.raise_for_status.return_value = None

        with patch("app.llm.client.requests.post", return_value=mock_response):
            parsed = parse_resume_with_llm("Ada Lovelace — Projects: Compiler Viz")

        self.assertEqual(len(parsed.profile.projects), 1)
        project = parsed.profile.projects[0]
        self.assertTrue(project.id.startswith("proj_"))
        self.assertEqual(len(project.bullets), 1)
        self.assertTrue(project.bullets[0].id.startswith("proj_"))

    def test_two_page_guardrail_allows_two_pages_and_warns_above_two(self) -> None:
        diff = TailoredDiff(
            language="en",
            headline="Python Engineer",
            tailored_summary="Python developer.",
            selected_bullet_ids=["exp_acme_1"],
        )

        def _fake_two_page_pdf(_html: str, pdf_path: Path) -> None:
            _write_blank_pdf(pdf_path, page_count=2)

        with patch("app.tailor.renderer.render_html_to_pdf", side_effect=_fake_two_page_pdf):
            _, pages_two, warning_two = render_tailored_resume_pdf(job_id=201, profile=self.profile, diff=diff, output_dir=self.tmp_path)

        self.assertEqual(pages_two, 2)
        self.assertIsNone(warning_two)

        def _fake_three_page_pdf(_html: str, pdf_path: Path) -> None:
            _write_blank_pdf(pdf_path, page_count=3)

        with patch("app.tailor.renderer.render_html_to_pdf", side_effect=_fake_three_page_pdf):
            _, pages_three, warning_three = render_tailored_resume_pdf(
                job_id=202, profile=self.profile, diff=diff, output_dir=self.tmp_path
            )

        self.assertEqual(pages_three, 3)
        self.assertIsNotNone(warning_three)
        if warning_three is not None:
            self.assertEqual(warning_three.warning_type, "overflow_pages")
            self.assertIn("2 páginas", warning_three.details)

    def test_renderer_includes_academic_section_in_html(self) -> None:
        captured_html: list[str] = []

        def _capture_html(html_content: str, pdf_path: Path) -> None:
            captured_html.append(html_content)
            _write_blank_pdf(pdf_path, page_count=1)

        diff = TailoredDiff(
            language="pt",
            headline="Engenheira de Software Python",
            tailored_summary="Engenheira Python com monitoria universitária.",
            selected_bullet_ids=["exp_acme_1", "acad_cin_1"],
            bullet_rewrites={
                "exp_acme_1": BulletRewrite(
                    text="Construiu microsserviços Python e FastAPI reduzindo latência em 40%.",
                    reason="Tradução PT-BR",
                    target_term="microsserviços",
                ),
                "acad_cin_1": BulletRewrite(
                    text="Orientou 60 estudantes em algoritmos Python e otimização SQL.",
                    reason="Tradução PT-BR",
                    target_term="otimização SQL",
                ),
            },
        )
        with patch("app.tailor.renderer.render_html_to_pdf", side_effect=_capture_html):
            render_tailored_resume_pdf(job_id=203, profile=self.profile, diff=diff, output_dir=self.tmp_path)

        self.assertEqual(len(captured_html), 1)
        self.assertIn("Experiência Acadêmica & Monitorias", captured_html[0])
        self.assertIn("Monitoria de Algoritmos e Estruturas de Dados", captured_html[0])
