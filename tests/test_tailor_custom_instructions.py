"""Tests for custom_instructions, added_bullets verification/rendering, and POST /api/profile/bullets."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from pypdf import PdfWriter

from app.api.main import create_app
from app.models.profile import (
    ExperienceBullet,
    ExperienceEntry,
    MasterProfile,
    ProfileIdentity,
    ProjectEntry,
    SkillGroup,
    load_master_profile,
    save_master_profile,
)
from app.tailor.models import AddedBullet, TailoredDiff
from app.tailor.postprocess import normalize_pt_first_person_bullets, reconcile_selected_skills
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
        identity=ProfileIdentity(full_name="Ada Lovelace", headline="Backend Engineer", email="ada@example.com"),
        experiences=[
            ExperienceEntry(
                id="exp_alpha",
                company="Alpha Corp",
                role="Full-Stack Developer",
                bullets=[ExperienceBullet(id="exp_alpha_1", text="Built REST APIs in Python.")],
            )
        ],
    )


class TestCustomInstructionsAndAddedBullets(unittest.TestCase):
    def test_verify_blocks_unprompted_added_bullets_and_allows_prompted_ones(self) -> None:
        profile = _sample_profile()
        diff = TailoredDiff(
            language="pt",
            selected_bullet_ids=["exp_alpha_1", "added_exp_alpha_mcp"],
            added_bullets=[
                AddedBullet(
                    id="added_exp_alpha_mcp",
                    entry_id="exp_alpha",
                    text="Implementou integrações via Model Context Protocol (MCP).",
                    reason="User instruction",
                    target_term="MCP",
                )
            ],
        )

        unprompted = verify_tailored_diff(profile, diff, allow_added_bullets=False)
        self.assertTrue(any(item.warning_type == "unprompted_added_bullet" for item in unprompted))

        prompted = verify_tailored_diff(profile, diff, allow_added_bullets=True)
        self.assertEqual(prompted, [])

        bad_entry_diff = TailoredDiff(
            language="pt",
            added_bullets=[AddedBullet(id="added_bad", entry_id="nonexistent", text="Test")],
        )
        bad_warnings = verify_tailored_diff(profile, bad_entry_diff, allow_added_bullets=True)
        self.assertTrue(any(item.warning_type == "unknown_bullet_id" for item in bad_warnings))

    def test_renderer_merges_added_bullets_into_target_entry_with_pt_first_person(self) -> None:
        profile = _sample_profile()
        diff = TailoredDiff(
            language="pt",
            selected_bullet_ids=["exp_alpha_1"],
            added_bullets=[
                AddedBullet(
                    id="added_exp_alpha_mcp",
                    entry_id="exp_alpha",
                    text="Implementou servidores MCP em Python.",
                )
            ],
        )
        normalize_pt_first_person_bullets(diff)
        captured_html: list[str] = []

        def fake_render(html_content: str, output_path: Path) -> Path:
            captured_html.append(html_content)
            _write_single_page_pdf(output_path)
            return output_path

        with tempfile.TemporaryDirectory() as tmp_dir, patch("app.tailor.renderer.render_html_to_pdf", side_effect=fake_render):
            render_tailored_resume_pdf(2460, profile, diff, output_dir=Path(tmp_dir), template_id="jakes")

        html = captured_html[0]
        self.assertIn("Implementei servidores MCP em Python.", html)

    def test_promote_bullet_endpoint_appends_without_duplicates(self) -> None:
        profile = _sample_profile()
        with tempfile.TemporaryDirectory() as tmp_dir:
            profile_path = Path(tmp_dir) / "master_profile.json"
            save_master_profile(profile, profile_path)

            with (
                patch("app.api.routers.profile.load_master_profile", side_effect=lambda: load_master_profile(profile_path)),
                patch("app.api.routers.profile.save_master_profile", side_effect=lambda p: save_master_profile(p, profile_path)),
            ):
                client = TestClient(create_app())
                res = client.post(
                    "/api/profile/bullets",
                    json={
                        "entry_id": "exp_alpha",
                        "bullet_id": "added_exp_alpha_mcp",
                        "text": "Implementei integrações com MCP em Python.",
                        "tags": ["MCP"],
                    },
                )
                self.assertEqual(res.status_code, 200)
                self.assertEqual(len(res.json()["experiences"][0]["bullets"]), 2)

                dup_res = client.post(
                    "/api/profile/bullets",
                    json={
                        "entry_id": "exp_alpha",
                        "bullet_id": "added_exp_alpha_mcp",
                        "text": "Implementei integrações com MCP em Python.",
                    },
                )
                self.assertEqual(dup_res.status_code, 200)
                self.assertEqual(len(dup_res.json()["experiences"][0]["bullets"]), 2)

    def test_domain_skill_reconciler_avoids_generic_bucket_duplicates_and_english_leaks(self) -> None:
        profile = MasterProfile(
            identity=ProfileIdentity(full_name="Ada", headline="Engineer"),
            experiences=[
                ExperienceEntry(
                    id="exp_alpha",
                    company="Alpha",
                    role="Dev",
                    bullets=[
                        ExperienceBullet(
                            id="exp_alpha_1",
                            text="Construí agente com Vertex AI Gemini, AWS S3, Pandas, Microservices e Agile.",
                            tags=["Google Cloud", "Gemini", "AWS S3", "Pandas", "Microservices", "Agile"],
                        )
                    ],
                )
            ],
            projects=[
                ProjectEntry(
                    id="proj_web",
                    name="Web",
                    tech_stack=["React 19", "TypeScript", "Pydantic", "Playwright"],
                    bullets=[
                        ExperienceBullet(
                            id="proj_web_1",
                            text="Criei interface em React 19 e TypeScript com Pydantic e Playwright.",
                            tags=["React 19", "TypeScript", "Pydantic", "Playwright"],
                        )
                    ],
                )
            ],
            skill_groups=[
                SkillGroup(category="Frontend Development", skills=["React 19", "TypeScript"]),
                SkillGroup(category="Cloud & DevOps", skills=["AWS", "GCP", "Pandas"]),
                SkillGroup(category="Testing & Methodologies", skills=["Microservices", "Agile", "Playwright"]),
            ],
        )
        diff = TailoredDiff(
            language="pt",
            selected_bullet_ids=["exp_alpha_1", "proj_web_1"],
            selected_skill_groups=[
                SkillGroup(category="Inteligência Artificial & LLMs", skills=["Vertex AI"]),
                SkillGroup(category="Linguagens & Backend", skills=["Python"]),
                SkillGroup(category="Cloud, Dados & DevOps", skills=["GCP", "AWS"]),
                SkillGroup(category="Engenharia de Software & Práticas", skills=["Metodologias Ágeis"]),
            ],
        )
        reconcile_selected_skills(profile, diff)
        by_cat = {group.category: group.skills for group in diff.selected_skill_groups}
        practices = by_cat["Engenharia de Software & Práticas"]

        all_skills = [skill for skills in by_cat.values() for skill in skills]
        self.assertNotIn("Google Cloud", all_skills)
        self.assertNotIn("AWS S3", all_skills)
        self.assertNotIn("Gemini", all_skills)
        self.assertNotIn("Agile", practices)
        self.assertNotIn("Microservices", practices)
        self.assertIn("Microsserviços", practices)
        self.assertIn("Playwright", practices)
        self.assertIn("Pydantic", by_cat["Linguagens & Backend"])
        self.assertIn("Pandas", by_cat["Cloud, Dados & DevOps"])
        self.assertIn("Desenvolvimento Frontend", by_cat)
        self.assertIn("React 19", by_cat["Desenvolvimento Frontend"])
        self.assertIn("TypeScript", by_cat["Desenvolvimento Frontend"])
        self.assertNotIn("React 19", practices)
