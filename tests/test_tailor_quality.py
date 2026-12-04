"""Tests for tailoring quality: localization, bullet ordering, tech normalization, skill reconciliation, and PT/EN numbers."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from pypdf import PdfWriter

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
from app.tailor.localization import localize_date, localize_location, localize_role
from app.tailor.models import BulletRewrite, TailoredDiff
from app.tailor.postprocess import (
    extract_normalized_numbers,
    normalize_diff_tech_terms,
    normalize_pt_first_person_bullets,
    normalize_pt_first_person_verb,
    normalize_tech_terms,
    reconcile_selected_skills,
)
from app.tailor.renderer import render_tailored_resume_pdf
from app.tailor.service import verify_tailored_diff


def _write_single_page_pdf(path: Path) -> None:
    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as handle:
        writer.write(handle)


def _sample_profile() -> MasterProfile:
    return MasterProfile(
        identity=ProfileIdentity(
            full_name="Ada Lovelace",
            headline="Full-Stack Software Engineer",
            email="ada@example.com",
            phone="+55 (81) 99999-0000",
            location="Recife, PE, Brazil",
            linkedin_url="https://linkedin.com/in/adalovelace",
            github_url="https://github.com/adalovelace",
        ),
        default_summary="Software engineer building Python APIs and AI pipelines.",
        experiences=[
            ExperienceEntry(
                id="exp_alpha",
                company="Alpha Corp",
                role="Full-Stack Developer",
                location="Recife, PE, Brazil - Hybrid",
                start_date="Apr 2025",
                end_date="Present",
                bullets=[
                    ExperienceBullet(
                        id="exp_alpha_1",
                        text="Optimized SQL queries reducing latency by 90%.",
                        tags=["Python", "SQL"],
                    ),
                    ExperienceBullet(
                        id="exp_alpha_2",
                        text="Built AI code review engine with Vertex AI Gemini cutting review time by 40%.",
                        tags=["Vertex AI", "Gemini"],
                    ),
                ],
            ),
            ExperienceEntry(
                id="exp_beta",
                company="Beta Corp",
                role="Solutions Developer",
                location="Recife, PE, Brazil - On-Site",
                start_date="Jul 2024",
                end_date="Apr 2025",
                bullets=[
                    ExperienceBullet(
                        id="exp_beta_1",
                        text="Parsed 1,172 regulatory PDF pages using Python and Pandas.",
                        tags=["Python", "Pandas"],
                    ),
                ],
            ),
        ],
        projects=[
            ProjectEntry(
                id="proj_legal",
                name="Legal Search",
                role="Creator / Developer",
                tech_stack=["Django", "Docker", "Playwright"],
                url="https://github.com/adalovelace/legal-search",
                bullets=[
                    ExperienceBullet(
                        id="proj_legal_1",
                        text="Processed over 1,500 PDFs into S3 storage with Celery and Docker.",
                        tags=["AWS S3", "Celery", "Docker"],
                    ),
                    ExperienceBullet(
                        id="proj_legal_2",
                        text="Built Playwright scrapers with LangChain and Pydantic schemas.",
                        tags=["Playwright", "LangChain", "Pydantic"],
                    ),
                ],
            ),
        ],
        education=[
            EducationEntry(
                institution="CESAR School",
                degree="Bachelor of Science in Computer Science",
                location="Recife, PE, Brazil",
                start_date="Aug 2023",
                end_date="Aug 2027",
                highlights=["Core Coursework: Algorithms and Databases."],
            )
        ],
        skill_groups=[
            SkillGroup(category="Backend & AI", skills=["Python", "Django", "LangChain"]),
            SkillGroup(category="Cloud & DevOps", skills=["AWS", "GCP", "Docker"]),
        ],
        languages=[
            LanguageEntry(language="English", proficiency="Fluent (B2 Certified)"),
            LanguageEntry(language="Portuguese", proficiency="Native"),
        ],
    )


class TestTailorQuality(unittest.TestCase):
    def test_localization_pt_dates_locations_and_roles(self) -> None:
        self.assertEqual(localize_date("Apr 2025", "pt"), "Abr 2025")
        self.assertEqual(localize_date("Present", "pt"), "Presente")
        self.assertEqual(localize_date("Aug 2023", "pt"), "Ago 2023")
        self.assertEqual(localize_location("Recife, PE, Brazil - Hybrid", "pt"), "Recife, PE, Brasil - Híbrido")
        self.assertEqual(localize_location("Recife, PE, Brazil - On-Site", "pt"), "Recife, PE, Brasil - Presencial")
        self.assertEqual(localize_role("Full-Stack Developer", "pt"), "Desenvolvedor Full-Stack")
        self.assertEqual(localize_role("Full-Stack Developer", "pt", "Engenheiro Full-Stack"), "Engenheiro Full-Stack")
        self.assertEqual(localize_role("Creator / Developer", "pt"), "Criador / Desenvolvedor")

    def test_tech_term_normalizer(self) -> None:
        raw = "Built Fast API and Lang Chain agents with LLMS, REST APIS, pg vector, and Git Lab CI."
        self.assertEqual(
            normalize_tech_terms(raw),
            "Built FastAPI and LangChain agents with LLMs, REST APIs, pgvector, and GitLab CI.",
        )
        diff = TailoredDiff(
            headline="Fast API & LLMS Engineer",
            tailored_summary="Lang Graph and APIS",
            selected_skill_groups=[SkillGroup(category="AI", skills=["Lang Chain", "O Auth 2"])],
            bullet_rewrites={"exp_alpha_1": BulletRewrite(text="Used Fast API and APIS")},
        )
        normalize_diff_tech_terms(diff)
        self.assertEqual(diff.headline, "FastAPI & LLMs Engineer")
        self.assertEqual(diff.tailored_summary, "LangGraph and APIs")
        self.assertEqual(diff.selected_skill_groups[0].skills, ["LangChain", "OAuth2"])
        self.assertEqual(diff.bullet_rewrites["exp_alpha_1"].text, "Used FastAPI and APIs")

    def test_pt_en_thousand_separator_numbers_do_not_trigger_false_positive(self) -> None:
        profile = _sample_profile()
        self.assertEqual(extract_normalized_numbers("1,500 PDFs"), extract_normalized_numbers("1.500 PDFs"))
        self.assertEqual(extract_normalized_numbers("1,172 pages"), extract_normalized_numbers("1.172 páginas"))

        diff = TailoredDiff(
            language="pt",
            selected_bullet_ids=["exp_beta_1", "proj_legal_1"],
            bullet_rewrites={
                "exp_beta_1": BulletRewrite(
                    text="Analisou 1.172 páginas de PDFs regulatórios com Python e Pandas.",
                    reason="Tradução PT-BR",
                ),
                "proj_legal_1": BulletRewrite(
                    text="Processou mais de 1.500 PDFs no S3 com Celery e Docker.",
                    reason="Tradução PT-BR",
                ),
            },
        )
        warnings = verify_tailored_diff(profile, diff)
        self.assertEqual([item for item in warnings if item.warning_type == "new_number"], [])

        diff_hallucinated = TailoredDiff(
            language="pt",
            selected_bullet_ids=["exp_beta_1"],
            bullet_rewrites={
                "exp_beta_1": BulletRewrite(
                    text="Analisou 1.172 páginas reduzindo custos em 99%.",
                    reason="Tradução PT-BR",
                ),
            },
        )
        hallucinated_warnings = verify_tailored_diff(profile, diff_hallucinated)
        self.assertEqual(len([item for item in hallucinated_warnings if item.warning_type == "new_number"]), 1)

    def test_reconcile_selected_skills_mirrors_evidenced_profile_skills(self) -> None:
        profile = _sample_profile()
        diff = TailoredDiff(
            language="pt",
            selected_bullet_ids=["exp_beta_1", "proj_legal_1", "proj_legal_2"],
            selected_skill_groups=[
                SkillGroup(category="Backend & IA", skills=["Python", "Django", "LangChain"]),
                SkillGroup(category="Cloud & DevOps", skills=["Docker"]),
            ],
        )
        reconcile_selected_skills(profile, diff)
        all_skills = [skill for group in diff.selected_skill_groups for skill in group.skills]
        self.assertIn("AWS", all_skills)
        self.assertIn("Pandas", all_skills)
        self.assertIn("Playwright", all_skills)
        self.assertIn("Pydantic", all_skills)
        self.assertNotIn("GCP", all_skills)

    def test_renderer_preserves_selected_bullet_order_and_full_pt_localization(self) -> None:
        profile = _sample_profile()
        diff = TailoredDiff(
            language="pt",
            headline="Engenheiro de IA",
            selected_bullet_ids=["exp_alpha_2", "exp_alpha_1", "proj_legal_2", "proj_legal_1"],
            localized_roles={"exp_alpha": "Desenvolvedor Full-Stack", "proj_legal": "Criador / Desenvolvedor"},
            localized_education=[
                EducationEntry(
                    institution="CESAR School",
                    degree="Bacharelado em Ciência da Computação",
                    location="Recife, PE, Brasil",
                    start_date="Ago 2023",
                    end_date="Ago 2027",
                    highlights=["Disciplinas Base: Algoritmos e Bancos de Dados."],
                )
            ],
        )

        captured_html: list[str] = []

        def fake_render(html_content: str, output_path: Path) -> Path:
            captured_html.append(html_content)
            _write_single_page_pdf(output_path)
            return output_path

        with tempfile.TemporaryDirectory() as tmp_dir, patch("app.tailor.renderer.render_html_to_pdf", side_effect=fake_render):
            render_tailored_resume_pdf(
                job_id=2460,
                profile=profile,
                diff=diff,
                output_dir=Path(tmp_dir),
                template_id="jakes",
            )

        html = captured_html[0]
        self.assertLess(html.index("Vertex AI Gemini"), html.index("Optimized SQL queries"))
        self.assertLess(html.index("Playwright scrapers"), html.index("Processed over 1,500 PDFs"))
        self.assertIn("Desenvolvedor Full-Stack", html)
        self.assertIn("Abr 2025 \u2013 Presente", html)
        self.assertIn("Recife, PE, Brasil - Híbrido", html)
        self.assertIn("Bacharelado em Ciência da Computação", html)
        self.assertIn("Inglês:", html)
        self.assertIn("Fluente (Certificação B2)", html)
        self.assertIn("Português:", html)
        self.assertIn("Nativo", html)
        self.assertIn("break-after: avoid", html)
        self.assertIn('class="contact-row"', html)

    def test_pt_first_person_leading_verb_normalizer(self) -> None:
        self.assertEqual(
            normalize_pt_first_person_verb("Projetou motor de revisão que reduziu o tempo em 40%."),
            "Projetei motor de revisão que reduziu o tempo em 40%.",
        )
        self.assertEqual(
            normalize_pt_first_person_verb("Eu construiu pipeline em Python."),
            "Construí pipeline em Python.",
        )
        self.assertEqual(
            normalize_pt_first_person_verb("Eu implementei APIs REST."),
            "Implementei APIs REST.",
        )
        pt_diff = TailoredDiff(
            language="pt",
            bullet_rewrites={
                "exp_alpha_1": BulletRewrite(text="Arquitetou microsserviços em Python."),
                "exp_alpha_2": BulletRewrite(text="Manteve infraestrutura Linux."),
            },
        )
        normalize_pt_first_person_bullets(pt_diff)
        self.assertEqual(pt_diff.bullet_rewrites["exp_alpha_1"].text, "Arquitetei microsserviços em Python.")
        self.assertEqual(pt_diff.bullet_rewrites["exp_alpha_2"].text, "Mantive infraestrutura Linux.")

        en_diff = TailoredDiff(
            language="en",
            bullet_rewrites={"exp_alpha_1": BulletRewrite(text="Engineered REST APIs.")},
        )
        normalize_pt_first_person_bullets(en_diff)
        self.assertEqual(en_diff.bullet_rewrites["exp_alpha_1"].text, "Engineered REST APIs.")
