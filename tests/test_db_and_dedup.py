import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db import (
    JobRow,
    compute_canonical_key,
    compute_url_hash,
    init_db,
    save_evaluation,
    upsert_scraped_jobs,
)
from app.models.enums import MatchLevelEnum, SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.models.match import LlmEvaluation, ProfileMatch, ResumeMatch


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


if __name__ == "__main__":
    unittest.main()
