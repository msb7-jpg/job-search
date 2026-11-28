import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from pypdf import PdfWriter
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.api.main import create_app
from app.db import init_db, save_evaluation, upsert_scraped_jobs
from app.models.enums import SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.models.profile import (
    EducationEntry,
    ExperienceBullet,
    ExperienceEntry,
    LanguageEntry,
    MasterProfile,
    ProfileIdentity,
    SkillGroup,
)
from app.tailor.models import (
    BulletRewrite,
    JdQualification,
    JdResponsibility,
    JdRubric,
    ReadabilityCheckItem,
    SkillAlignmentItem,
    TailoredDiff,
)
from app.tailor.scoring import compute_ats_breakdown
from app.tailor.text_utils import normalize_text, term_in_text, tokenize_text


def _write_blank_pdf(path: Path, page_count: int) -> None:
    writer = PdfWriter()
    for _ in range(page_count):
        writer.add_blank_page(width=595, height=842)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as file_handle:
        writer.write(file_handle)


def sample_pt_profile() -> MasterProfile:
    return MasterProfile(
        identity=ProfileIdentity(
            full_name="Miguel Batista", headline="Desenvolvedor Full-Stack", email="miguel@example.com", location="Recife, PE"
        ),
        default_summary="Desenvolvedor de Software com experiência em Python, Django, APIs REST e testes com Pytest.",
        experiences=[
            ExperienceEntry(
                id="exp_motorola",
                company="Projeto CIn Motorola",
                role="Desenvolvedor Full-Stack",
                start_date="2025-04",
                end_date="Present",
                bullets=[
                    ExperienceBullet(
                        id="exp_motorola_1", text="Desenvolver APIs RESTful escaláveis em Python e Django com consultas SQL otimizadas."
                    ),
                    ExperienceBullet(
                        id="exp_motorola_2", text="Implementar execução paralela de testes automatizados com Pytest em pipelines CI/CD."
                    ),
                ],
            ),
            ExperienceEntry(
                id="exp_masterboi",
                company="Masterboi",
                role="Desenvolvedor de Soluções",
                start_date="2024-07",
                end_date="2025-04",
                bullets=[
                    ExperienceBullet(
                        id="exp_masterboi_3",
                        text="Manter infraestrutura com Docker, VMs Linux e ambientes de runners auto-hospedados do GitHub Actions, garantindo alta disponibilidade.",
                    ),
                ],
            ),
        ],
        education=[EducationEntry(institution="CESAR School", degree="Bacharelado em Ciência da Computação")],
        skill_groups=[SkillGroup(category="Backend", skills=["Python", "Django", "SQL", "Pytest", "Docker"])],
        languages=[LanguageEntry(language="Inglês", proficiency="Avançado")],
    )


class TestHybridScoring(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp_dir.name)
        self.profile = sample_pt_profile()

    def tearDown(self) -> None:
        self.tmp_dir.cleanup()

    def test_models_round_trip_and_effective_bullets(self) -> None:
        rubric = JdRubric(
            ats_keywords=["Python", "Django", "CI/CD", "Golang"],
            required_skills=["Python", "Django", "Golang"],
            responsibilities=[JdResponsibility(topic="APIs REST em Python", evidence_bullet_ids=["exp_motorola_1"])],
            qualifications=[JdQualification(requirement="Graduação em Computação", met=True)],
        )
        diff = TailoredDiff(
            language="pt",
            headline="Técnico de Desenvolvimento de Software",
            tailored_summary="Desenvolvedor Python e Django.",
            selected_bullet_ids=["exp_motorola_1", "exp_masterboi_3"],
            bullet_rewrites={
                "exp_motorola_1": BulletRewrite(
                    text="Desenvolver APIs RESTful escaláveis em Python e Django com ORM e SQL otimizados.",
                    reason="Destaca ORM exigido na vaga.",
                    target_term="ORM",
                )
            },
            jd_rubric=rubric,
        )
        restored = TailoredDiff.model_validate_json(diff.model_dump_json())
        self.assertEqual(restored.selected_bullet_ids, ["exp_motorola_1", "exp_masterboi_3"])
        self.assertEqual(restored.bullet_rewrites["exp_motorola_1"].target_term, "ORM")
        effective = restored.effective_bullets(self.profile.all_experience_bullets())
        self.assertEqual(effective["exp_masterboi_3"], self.profile.all_experience_bullets()["exp_masterboi_3"])
        self.assertIn("ORM", effective["exp_motorola_1"])

    def test_unicode_pt_normalization_and_stopwords_excluded(self) -> None:
        self.assertEqual(normalize_text("Técnico em Código & Integração!"), "tecnico em codigo & integracao!")
        tokens = tokenize_text("Técnico de práticas de código e soluções de integração com você ou um time.")
        for fragment in ("cnico", "digo", "voc", "es", "pr", "ticas"):
            self.assertNotIn(fragment, tokens)
        self.assertIn("integracao", tokens)
        self.assertTrue(term_in_text("Integração Contínua", normalize_text("Pipelines de integração contínua com Pytest")))

        diff = TailoredDiff(
            language="pt",
            headline="Técnico de Desenvolvimento",
            tailored_summary="Desenvolvedor Python e Django.",
            selected_bullet_ids=["exp_motorola_1", "exp_motorola_2"],
        )
        jd_pt = "Técnico de Desenvolvimento de Software. Você vai escrever código limpo de boas práticas para problemas de integração com Python, Django, SQL e testes."
        breakdown = compute_ats_breakdown(
            profile=self.profile, diff=diff, job_title="Técnico de Desenvolvimento de Software", description_md=jd_pt, page_count=1
        )
        all_terms = set(breakdown.sections[0].matched_items + breakdown.sections[0].missing_items)
        for bad_term in ("cnico", "digo", "voc", "de", "em", "ou", "um"):
            self.assertNotIn(bad_term, all_terms)

    def test_hybrid_five_sections_and_patch_recalculation(self) -> None:
        rubric = JdRubric(
            ats_keywords=["Python", "Django", "APIs RESTful", "CI/CD", "Golang", "LGPD"],
            required_skills=["Python", "Django", "PostgreSQL", "Golang"],
            responsibilities=[
                JdResponsibility(topic="Construir APIs REST em Python", evidence_bullet_ids=["exp_motorola_1"]),
                JdResponsibility(topic="Manter pipelines de CI/CD", evidence_bullet_ids=["exp_motorola_2"]),
                JdResponsibility(topic="Atendimento ITIL ao usuário", evidence_bullet_ids=[]),
            ],
            qualifications=[
                JdQualification(requirement="Graduação em Computação", met=True),
                JdQualification(requirement="Conhecimento em LGPD", met=False),
            ],
        )
        diff = TailoredDiff(
            language="pt",
            headline="Técnico de Desenvolvimento",
            tailored_summary="Desenvolvedor Python e Django com experiência em APIs RESTful e CI/CD.",
            selected_skill_groups=[SkillGroup(category="Backend", skills=["Python", "Django", "SQL", "Pytest"])],
            selected_bullet_ids=["exp_motorola_1", "exp_motorola_2"],
            jd_rubric=rubric,
        )
        full_breakdown = compute_ats_breakdown(
            profile=self.profile,
            diff=diff,
            job_title="Técnico de Desenvolvimento",
            description_md="Python, Django, Golang, ITIL, LGPD",
            page_count=1,
        )
        self.assertEqual(full_breakdown.sections[2].score, 67)
        self.assertEqual(full_breakdown.sections[3].score, 50)
        self.assertEqual(full_breakdown.sections[2].missing_items, ["Atendimento ITIL ao usuário"])
        self.assertEqual(full_breakdown.sections[3].missing_items, ["Conhecimento em LGPD"])

        engine = init_db(self.tmp_path / "patch_recalc.db")
        with Session(engine) as session:
            job_item = JobItem(
                job_id="701",
                provider="LinkedIn",
                titulo="Técnico de Desenvolvimento",
                empresa="Um Telecom",
                localizacao="Recife",
                senioridade=SeniorityEnum.JUNIOR,
                modelo_trabalho=WorkModelEnum.HIBRIDO,
                link="https://example.com/jobs/701",
                descricao_completa="Vaga Python e Django com CI/CD e LGPD.",
            )
            pairs = upsert_scraped_jobs(session, [job_item]).to_evaluate
            save_evaluation(session, pairs[0][0], pairs[0][1], llm_status="APPROVED")
            session.commit()
            job_db_id = pairs[0][0].id

        app = create_app()
        app.dependency_overrides[get_db_session] = lambda: (yield from [Session(engine)])
        client = TestClient(app)

        edited_diff = diff.model_copy(update={"selected_bullet_ids": ["exp_motorola_1"]})
        with (
            patch("app.api.routers.tailor.load_master_profile", return_value=self.profile),
            patch("app.tailor.renderer.render_html_to_pdf", side_effect=lambda _html, path: _write_blank_pdf(path, 1)),
            patch("app.llm.client.requests.post", side_effect=AssertionError("LLM must not run on PATCH")),
        ):
            patch_resp = client.patch(
                f"/api/jobs/{job_db_id}/tailor", json={"diff": edited_diff.model_dump(mode="json"), "cover_letter_md": ""}
            )

        self.assertEqual(patch_resp.status_code, 200)
        patched_exp = patch_resp.json()["diff"]["ats_breakdown"]["sections"][2]
        self.assertEqual(patched_exp["score"], 33)

    def test_semantic_skill_alignments_and_readability_checks(self) -> None:
        rubric = JdRubric(
            ats_keywords=["Python", "Docker"],
            skill_alignments=[
                SkillAlignmentItem(skill="Container Orchestration", matched_by=["Docker"], met=True),
                SkillAlignmentItem(skill="Automated Testing", matched_by=["exp_motorola_2"], met=True),
                SkillAlignmentItem(skill="Golang", matched_by=[], met=False),
            ],
            readability_checks=[
                ReadabilityCheckItem(label="Action-oriented bullets with clear impact", passed=True),
                ReadabilityCheckItem(label="Avoids generic buzzwords", passed=False),
            ],
        )
        diff = TailoredDiff(
            language="pt",
            headline="Engenheiro de Software Python",
            tailored_summary="Desenvolvedor Python com foco em APIs RESTful e Docker.",
            selected_skill_groups=[SkillGroup(category="Backend", skills=["Python", "Docker"])],
            selected_bullet_ids=["exp_motorola_1", "exp_motorola_2"],
            jd_rubric=rubric,
        )
        breakdown = compute_ats_breakdown(
            profile=self.profile,
            diff=diff,
            job_title="Python Developer",
            description_md="Python, Docker, Container Orchestration, Golang",
            page_count=1,
        )
        skills_sec = breakdown.sections[1]
        fmt_sec = breakdown.sections[4]
        self.assertEqual(skills_sec.score, 67)
        self.assertEqual(skills_sec.matched_items, ["Container Orchestration", "Automated Testing"])
        self.assertEqual(skills_sec.missing_items, ["Golang"])
        self.assertEqual(fmt_sec.score, 83)
        self.assertIn("Action-oriented bullets with clear impact", fmt_sec.matched_items)
        self.assertIn("Avoids generic buzzwords", fmt_sec.missing_items)

        without_docker = diff.model_copy(
            update={
                "tailored_summary": "Desenvolvedor Python com foco em APIs RESTful.",
                "selected_skill_groups": [SkillGroup(category="Backend", skills=["Python"])],
            }
        )
        recomputed = compute_ats_breakdown(
            profile=self.profile,
            diff=without_docker,
            job_title="Python Developer",
            description_md="Python, Docker, Container Orchestration, Golang",
            page_count=1,
        )
        self.assertEqual(recomputed.sections[1].score, 33)
        self.assertEqual(recomputed.sections[1].delta, -34)
