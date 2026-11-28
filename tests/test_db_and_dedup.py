import sqlite3
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import ClassVar
from unittest.mock import patch

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db import (
    ApplicationRow,
    JobRow,
    ScrapeRunRow,
    compute_canonical_key,
    compute_url_hash,
    get_jobs_for_pdf,
    get_pending_llm_jobs,
    init_db,
    save_evaluation,
    upsert_scraped_jobs,
)
from app.models.enums import MatchLevelEnum, SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.models.match import LlmEvaluation, ProfileMatch, ResumeMatch
from app.pipeline import rejudge_pending_jobs, run_pipeline
from app.providers import JobProviderStrategy, ProviderContext, ProviderRegistry


class TestDbAndDeduplication(unittest.TestCase):
    def test_wal_mode_and_url_hash_dedup(self) -> None:
        with TemporaryDirectory() as tmpdir:
            db_path = Path(tmpdir) / "test.db"
            engine = init_db(db_path)

            with engine.connect() as conn:
                mode = conn.execute(text("PRAGMA journal_mode;")).scalar()
                self.assertEqual(str(mode).lower(), "wal")

            # Mesma URL com tracking params diferentes e subdomínio regional LinkedIn devem gerar mesmo url_hash
            hash_one = compute_url_hash("https://example.com/jobs/123/?utm_source=linkedin&trk=abc")
            hash_two = compute_url_hash("https://example.com/jobs/123")
            self.assertEqual(hash_one, hash_two)
            self.assertEqual(
                compute_url_hash("https://br.linkedin.com/jobs/view/python-dev-123"),
                compute_url_hash("https://www.linkedin.com/jobs/view/python-dev-123"),
            )

            vaga = JobItem(
                job_id="123",
                provider="LinkedIn",
                titulo="Python Junior Developer",
                empresa="Acme",
                localizacao="Remote",
                senioridade=SeniorityEnum.JUNIOR,
                modelo_trabalho=WorkModelEnum.REMOTO,
                link="https://example.com/jobs/123",
                descricao_completa="Python Django FastAPI",
                match_curriculo=ResumeMatch(
                    perfil=ProfileMatch(score_porcentagem=85, nivel=MatchLevelEnum.EXCELENTE, habilidades_compativeis=["Python"]),
                    avaliacao_llm=LlmEvaluation(aprovado=True, score_llm=90, status="APPROVED", justificativa="OK"),
                ),
            )

            with Session(engine) as session:
                res_one = upsert_scraped_jobs(session, [vaga])
                self.assertEqual(len(res_one.newly_inserted), 1)
                self.assertEqual(len(res_one.already_evaluated), 0)
                save_evaluation(session, res_one.newly_inserted[0][0], vaga, llm_status="APPROVED")
                session.commit()

                # Segunda execução: mesma vaga não deve ser reavaliada nem contada como nova
                res_two = upsert_scraped_jobs(session, [vaga])
                self.assertEqual(len(res_two.newly_inserted), 0)
                self.assertEqual(len(res_two.requeued_existing), 0)
                self.assertEqual(len(res_two.already_evaluated), 1)
            engine.dispose()

    def test_canonical_key_preserves_cross_provider_but_deduplicates_same_provider(self) -> None:
        with TemporaryDirectory() as tmpdir:
            db_path = Path(tmpdir) / "test.db"
            engine = init_db(db_path)

            vaga_linkedin = JobItem(
                job_id="li_1",
                provider="LinkedIn",
                titulo="Backend Python Jr",
                empresa="TechCorp",
                modelo_trabalho=WorkModelEnum.REMOTO,
                link="https://linkedin.com/jobs/view/1",
            )
            vaga_linkedin_repost = JobItem(
                job_id="li_2",
                provider="LinkedIn",
                titulo="Backend Python Jr",
                empresa="TechCorp",
                modelo_trabalho=WorkModelEnum.REMOTO,
                link="https://linkedin.com/jobs/view/2",
            )
            vaga_gupy = JobItem(
                job_id="gupy_1",
                provider="Gupy",
                titulo="Backend Python Jr",
                empresa="TechCorp",
                modelo_trabalho=WorkModelEnum.REMOTO,
                link="https://techcorp.gupy.io/jobs/1",
            )
            self.assertEqual(
                compute_canonical_key("TechCorp", "Backend Python Jr", "Remoto"),
                compute_canonical_key("techcorp", "backend python jr", "remoto"),
            )

            with Session(engine) as session:
                res_one = upsert_scraped_jobs(session, [vaga_linkedin, vaga_gupy])
                self.assertEqual(len(res_one.newly_inserted), 2)
                self.assertEqual(res_one.newly_inserted[0][0].canonical_key, res_one.newly_inserted[1][0].canonical_key)
                self.assertNotEqual(res_one.newly_inserted[0][0].url, res_one.newly_inserted[1][0].url)
                save_evaluation(session, res_one.newly_inserted[0][0], vaga_linkedin, llm_status="APPROVED")
                session.commit()

                # Repost intra-provedor (outro job_id/URL no LinkedIn) deve ser reconhecido como já avaliado
                res_repost = upsert_scraped_jobs(session, [vaga_linkedin_repost])
                self.assertEqual(len(res_repost.newly_inserted), 0)
                self.assertEqual(len(res_repost.already_evaluated), 1)
            engine.dispose()

    def test_external_id_dedup_when_url_format_changes_and_requeued_not_counted_as_new(self) -> None:
        with TemporaryDirectory() as tmpdir:
            engine = init_db(Path(tmpdir) / "ext.db")
            vaga_old_url = JobItem(
                job_id="fullstack_uuid-1",
                provider="FullStack",
                titulo="Python Engineer",
                empresa="FullStack",
                modelo_trabalho=WorkModelEnum.REMOTO,
                link="https://talent.fullstack.com/jobs?jobId=uuid-1",
            )
            vaga_new_url = JobItem(
                job_id="fullstack_uuid-1",
                provider="FullStack",
                titulo="Python Engineer",
                empresa="FullStack",
                modelo_trabalho=WorkModelEnum.REMOTO,
                link="https://talent.fullstack.com/jobs/uuid-1",
            )
            with Session(engine) as session:
                first = upsert_scraped_jobs(session, [vaga_old_url])
                self.assertEqual(len(first.newly_inserted), 1)
                # Simula vaga legada sem ApplicationRow e sem JobEvaluationRow
                session.delete(first.newly_inserted[0][0].application)
                session.commit()

                second = upsert_scraped_jobs(session, [vaga_new_url])
                self.assertEqual(len(second.newly_inserted), 0)
                self.assertEqual(len(second.requeued_existing), 1)
                self.assertIsNotNone(second.requeued_existing[0][0].application)
                self.assertEqual(session.query(JobRow).count(), 1)
            engine.dispose()

    def test_init_db_sanitizes_legacy_orphan_approved_and_duplicate_external_ids(self) -> None:
        with TemporaryDirectory() as tmpdir:
            db_path = Path(tmpdir) / "legacy_sanitize.db"
            engine = init_db(db_path)
            engine.dispose()

            raw_conn = sqlite3.connect(db_path)
            raw_conn.executescript(
                """
                INSERT INTO jobs (
                    id, url_hash, canonical_key, external_id, provider, title, company,
                    location, work_model, seniority, url, description_md, posted_at, first_seen_at, last_seen_at
                ) VALUES
                    (1, 'hash_old', 'canon_1', 'fullstack_u1', 'FullStack', 'Python Dev', 'FullStack',
                     'Remote', 'Remoto', 'Junior', 'https://talent.fullstack.com/jobs?jobId=u1', '', 'Recente', '2026-11-25', '2026-11-25'),
                    (2, 'hash_new', 'canon_1', 'fullstack_u1', 'FullStack', 'Python Dev', 'FullStack',
                     'Remote', 'Remoto', 'Junior', 'https://talent.fullstack.com/jobs/u1', 'desc', 'Recente', '2026-11-26', '2026-11-27');
                INSERT INTO job_evaluations (
                    job_id, layer1_score, matched_skills_json, missing_skills_json,
                    llm_status, llm_approved, llm_score, llm_reasoning, evaluated_at
                ) VALUES (2, 90, '["Python"]', '[]', 'APPROVED', 1, 90, 'OK', '2026-11-27');
                """
            )
            raw_conn.commit()
            raw_conn.close()

            sanitized_engine = init_db(db_path)
            with Session(sanitized_engine) as session:
                jobs = list(session.scalars(select(JobRow)))
                self.assertEqual(len(jobs), 1)
                self.assertEqual(jobs[0].id, 2)
                app_row = session.scalar(select(ApplicationRow).where(ApplicationRow.job_id == 2))
                self.assertIsNotNone(app_row)
                if app_row is not None:
                    self.assertEqual(app_row.status, "NEW")
            sanitized_engine.dispose()

    def test_run_pipeline_twice_skips_enrichment_and_reports_zero_new(self) -> None:
        enrich_calls = 0

        @ProviderRegistry.register
        class RepeatTestProvider(JobProviderStrategy):
            provider_name: ClassVar[str] = "RepeatTest"
            supports_enrichment: ClassVar[bool] = True

            def search_jobs(self, context: ProviderContext) -> list[JobItem]:
                return [
                    JobItem(
                        job_id="rep_1",
                        titulo="Python Junior Developer",
                        empresa="RepeatCo",
                        localizacao="Remote",
                        senioridade=SeniorityEnum.JUNIOR,
                        modelo_trabalho=WorkModelEnum.REMOTO,
                        link="https://repeat.example.com/jobs/1",
                    )
                ]

            def enrich_job(self, job: JobItem, context: ProviderContext) -> JobItem | None:
                nonlocal enrich_calls
                enrich_calls += 1
                job.descricao_completa = "Python, Django, FastAPI, PostgreSQL, Docker, Git, Vue.js, React, TypeScript"
                return job

        try:
            with TemporaryDirectory() as tmpdir:
                db_path = Path(tmpdir) / "repeat.db"
                settings = Settings(database_path=db_path, usar_proxy=False, usar_filtro_llm=False, enriquecer_detalhes=True)

                first_stats = run_pipeline(settings=settings, providers_filter=["RepeatTest"], skip_pdf=True, use_user_config=False)
                self.assertEqual(first_stats["new"], 1)
                self.assertEqual(first_stats["skipped_existing"], 0)
                self.assertEqual(enrich_calls, 1)

                second_stats = run_pipeline(settings=settings, providers_filter=["RepeatTest"], skip_pdf=True, use_user_config=False)
                self.assertEqual(second_stats["new"], 0)
                self.assertEqual(second_stats["skipped_existing"], 1)
                self.assertEqual(enrich_calls, 1)

                engine = init_db(db_path)
                with Session(engine) as session:
                    runs = list(session.scalars(select(ScrapeRunRow).order_by(ScrapeRunRow.id)))
                    self.assertEqual(len(runs), 2)
                    self.assertEqual(runs[0].total_new, 1)
                    self.assertEqual(runs[1].total_new, 0)
                engine.dispose()
        finally:
            ProviderRegistry._providers.pop("repeattest", None)

    @patch("app.pipeline.export_pdfs_from_db")
    @patch("app.matchers.llm_matcher.verificar_servidor_llm_ativo", return_value=(True, "test-model"))
    @patch(
        "app.matchers.llm_matcher.avaliar_vaga_com_llm",
        return_value=LlmEvaluation(aprovado=True, score_llm=88, status="APPROVED", justificativa="Aprovada no retry"),
    )
    def test_pending_llm_rejudge_recovery(self, _mock_eval, _mock_ping, _mock_pdf) -> None:
        with TemporaryDirectory() as tmpdir:
            db_path = Path(tmpdir) / "test.db"
            settings = Settings(database_path=db_path, usar_proxy=False, usar_filtro_llm=True)
            engine = init_db(db_path)

            vaga = JobItem(
                job_id="p_1",
                provider="Gupy",
                titulo="Desenvolvedor Python Junior",
                empresa="Empresa X",
                localizacao="Remoto",
                senioridade=SeniorityEnum.JUNIOR,
                modelo_trabalho=WorkModelEnum.REMOTO,
                link="https://gupy.io/jobs/p_1",
                descricao_completa="Python, Django, FastAPI, PostgreSQL, Docker, Git, Vue.js, React, TypeScript",
            )

            with Session(engine) as session:
                novas = upsert_scraped_jobs(session, [vaga]).newly_inserted
                save_evaluation(session, novas[0][0], vaga, llm_status="PENDING")
                session.commit()
                self.assertEqual(len(get_pending_llm_jobs(session)), 1)

            aprovadas, rejeitadas, pendentes = rejudge_pending_jobs(settings=settings)
            self.assertEqual((aprovadas, rejeitadas, pendentes), (1, 0, 0))

            with Session(engine) as session:
                self.assertEqual(len(get_pending_llm_jobs(session)), 0)
                qualificadas, _ = get_jobs_for_pdf(session)
                self.assertEqual(len(qualificadas), 1)
                self.assertEqual(qualificadas[0].job_id, "p_1")
            engine.dispose()


if __name__ == "__main__":
    unittest.main()
