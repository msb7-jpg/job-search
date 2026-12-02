import sqlite3
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db import (
    ActiveScrapeRunError,
    JobRow,
    ScrapeRunRow,
    delete_scrape_run,
    init_db,
    list_jobs,
    reconcile_orphaned_running_runs,
    save_evaluation,
    update_application_status,
    upsert_scraped_jobs,
)
from app.models.enums import SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.pipeline import run_pipeline


def _make_job_item(job_id: str, title: str, company: str = "Acme") -> JobItem:
    return JobItem(
        job_id=job_id,
        provider="LinkedIn",
        titulo=title,
        empresa=company,
        localizacao="Remote",
        senioridade=SeniorityEnum.JUNIOR,
        modelo_trabalho=WorkModelEnum.REMOTO,
        link=f"https://example.com/jobs/{job_id}",
        descricao_completa="Python, FastAPI, Docker, PostgreSQL, Git, React, TypeScript",
    )


class TestDbRunLineageAndDeletion(unittest.TestCase):
    def test_init_db_migrates_existing_jobs_table_without_scrape_run_id(self) -> None:
        with TemporaryDirectory() as tmpdir:
            db_path = Path(tmpdir) / "legacy.db"
            raw_conn = sqlite3.connect(db_path)
            raw_conn.executescript(
                """
                CREATE TABLE scrape_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    started_at DATETIME NOT NULL,
                    finished_at DATETIME,
                    status VARCHAR(32) NOT NULL DEFAULT 'RUNNING',
                    providers_json TEXT NOT NULL DEFAULT '[]',
                    total_fetched INTEGER NOT NULL DEFAULT 0,
                    total_new INTEGER NOT NULL DEFAULT 0,
                    total_approved INTEGER NOT NULL DEFAULT 0,
                    total_rejected INTEGER NOT NULL DEFAULT 0,
                    error_log TEXT NOT NULL DEFAULT ''
                );
                CREATE TABLE jobs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    url_hash VARCHAR(16) NOT NULL UNIQUE,
                    canonical_key VARCHAR(16) NOT NULL,
                    external_id VARCHAR(128) NOT NULL,
                    provider VARCHAR(64) NOT NULL,
                    title VARCHAR(255) NOT NULL,
                    company VARCHAR(255) NOT NULL,
                    location VARCHAR(255) NOT NULL,
                    work_model VARCHAR(64) NOT NULL,
                    seniority VARCHAR(64) NOT NULL,
                    url TEXT NOT NULL,
                    description_md TEXT NOT NULL DEFAULT '',
                    posted_at VARCHAR(64) NOT NULL DEFAULT 'Recente',
                    first_seen_at DATETIME NOT NULL,
                    last_seen_at DATETIME NOT NULL
                );
                INSERT INTO jobs (
                    url_hash, canonical_key, external_id, provider, title, company,
                    location, work_model, seniority, url, first_seen_at, last_seen_at
                ) VALUES (
                    'legacyhash000001', 'canon00000000001', 'ext-1', 'LinkedIn',
                    'Python Dev', 'LegacyCo', 'Remote', 'Remoto', 'Junior',
                    'https://example.com/legacy', '2026-01-01', '2026-01-01'
                );
                """
            )
            raw_conn.commit()
            raw_conn.close()

            engine = init_db(db_path)
            with engine.connect() as conn:
                columns = {row[1] for row in conn.execute(text("PRAGMA table_info(jobs)"))}
                self.assertIn("scrape_run_id", columns)
                existing_run_id = conn.execute(text("SELECT scrape_run_id FROM jobs WHERE url_hash = 'legacyhash000001'")).scalar()
                self.assertIsNone(existing_run_id)
            engine.dispose()

    def test_upsert_and_list_jobs_by_scrape_run_id(self) -> None:
        with TemporaryDirectory() as tmpdir:
            engine = init_db(Path(tmpdir) / "test.db")
            with Session(engine) as session:
                run_one = ScrapeRunRow(status="COMPLETED")
                run_two = ScrapeRunRow(status="COMPLETED")
                session.add_all([run_one, run_two])
                session.commit()

                item_one = _make_job_item("job-1", "Python Backend Junior")
                item_two = _make_job_item("job-2", "FastAPI Engineer Junior")

                pairs_one = upsert_scraped_jobs(session, [item_one], scrape_run_id=run_one.id).newly_inserted
                self.assertEqual(pairs_one[0][0].scrape_run_id, run_one.id)
                save_evaluation(session, pairs_one[0][0], item_one, llm_status="APPROVED")
                session.commit()

                # Re-seeing item_one in run_two keeps original scrape_run_id
                result_two = upsert_scraped_jobs(session, [item_one, item_two], scrape_run_id=run_two.id)
                self.assertEqual(len(result_two.already_evaluated), 1)
                self.assertEqual(result_two.already_evaluated[0].scrape_run_id, run_one.id)
                self.assertEqual(result_two.newly_inserted[0][0].scrape_run_id, run_two.id)

                rows_one, total_one = list_jobs(session, scrape_run_id=run_one.id)
                rows_two, total_two = list_jobs(session, scrape_run_id=run_two.id)
                self.assertEqual(total_one, 1)
                self.assertEqual(rows_one[0].external_id, "job-1")
                self.assertEqual(total_two, 1)
                self.assertEqual(rows_two[0].external_id, "job-2")
            engine.dispose()

    @patch("app.pipeline._coletar_vagas_concorrente")
    def test_run_pipeline_links_new_jobs_to_scrape_run(self, mock_collect) -> None:
        with TemporaryDirectory() as tmpdir:
            db_path = Path(tmpdir) / "pipeline.db"
            settings = Settings(database_path=db_path, usar_proxy=False, usar_filtro_llm=False)
            mock_collect.return_value = ([_make_job_item("pipe-1", "Python Developer Junior")], ["LinkedIn"], [])

            run_pipeline(settings=settings, skip_pdf=True, use_user_config=False)

            engine = init_db(db_path)
            with Session(engine) as session:
                run_row = session.scalar(select(ScrapeRunRow))
                job_row = session.scalar(select(JobRow))
                self.assertIsNotNone(run_row)
                self.assertIsNotNone(job_row)
                if run_row is not None and job_row is not None:
                    self.assertEqual(job_row.scrape_run_id, run_row.id)
            engine.dispose()

    def test_delete_scrape_run_selective_cleanup_and_guards(self) -> None:
        with TemporaryDirectory() as tmpdir:
            engine = init_db(Path(tmpdir) / "delete.db")
            with Session(engine) as session:
                running_run = ScrapeRunRow(status="RUNNING")
                completed_run = ScrapeRunRow(status="COMPLETED")
                session.add_all([running_run, completed_run])
                session.commit()

                with self.assertRaises(ActiveScrapeRunError):
                    delete_scrape_run(session, running_run.id)

                self.assertIsNone(delete_scrape_run(session, 99999))

                items = [
                    _make_job_item("del-rej", "Rejected Job"),
                    _make_job_item("del-skip", "Skipped Job"),
                    _make_job_item("del-new", "Untriaged Approved Job"),
                    _make_job_item("keep-saved", "Saved Active Job"),
                    _make_job_item("keep-applied", "Applied Active Job"),
                    _make_job_item("keep-rescued", "Rescued Rejected Job"),
                    _make_job_item("keep-ignored", "Ignored Job"),
                ]
                pairs = upsert_scraped_jobs(session, items, scrape_run_id=completed_run.id).newly_inserted
                save_evaluation(session, pairs[0][0], pairs[0][1], llm_status="REJECTED")
                save_evaluation(session, pairs[1][0], pairs[1][1], llm_status="SKIPPED")
                save_evaluation(session, pairs[2][0], pairs[2][1], llm_status="APPROVED")
                save_evaluation(session, pairs[3][0], pairs[3][1], llm_status="APPROVED")
                save_evaluation(session, pairs[4][0], pairs[4][1], llm_status="APPROVED")
                save_evaluation(session, pairs[5][0], pairs[5][1], llm_status="REJECTED")
                save_evaluation(session, pairs[6][0], pairs[6][1], llm_status="APPROVED")
                session.commit()

                update_application_status(session, pairs[3][0].id, "SAVED")
                update_application_status(session, pairs[4][0].id, "APPLIED")
                update_application_status(session, pairs[5][0].id, "SAVED")
                update_application_status(session, pairs[6][0].id, "IGNORED")

                result = delete_scrape_run(session, completed_run.id)
                self.assertEqual(result, (3, 4))
                self.assertIsNone(session.get(ScrapeRunRow, completed_run.id))

                remaining = list(session.scalars(select(JobRow)))
                remaining_ids = {row.external_id for row in remaining}
                self.assertEqual(
                    remaining_ids,
                    {"keep-saved", "keep-applied", "keep-rescued", "keep-ignored"},
                )
                for row in remaining:
                    self.assertIsNone(row.scrape_run_id)
            engine.dispose()

    def test_concurrent_init_db_on_fresh_file_is_thread_safe(self) -> None:
        with TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "concurrent_init.db"
            with ThreadPoolExecutor(max_workers=8) as executor:
                engines = list(executor.map(init_db, [db_path] * 8))
            self.assertEqual(len(engines), 8)

    def test_reconcile_orphaned_running_runs_marks_failed(self) -> None:
        with TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "reconcile.db"
            engine = init_db(db_path)
            with Session(engine) as session:
                orphan = ScrapeRunRow(status="RUNNING")
                completed = ScrapeRunRow(status="COMPLETED")
                session.add_all([orphan, completed])
                session.commit()
                orphan_id = orphan.id
                completed_id = completed.id

            reconciled = reconcile_orphaned_running_runs(db_path)
            self.assertEqual(reconciled, 1)

            with Session(engine) as session:
                orphan_row = session.get(ScrapeRunRow, orphan_id)
                completed_row = session.get(ScrapeRunRow, completed_id)
                assert orphan_row is not None
                assert completed_row is not None
                self.assertEqual(orphan_row.status, "FAILED")
                self.assertIsNotNone(orphan_row.finished_at)
                self.assertIn("interrupted", orphan_row.error_log)
                self.assertEqual(completed_row.status, "COMPLETED")


if __name__ == "__main__":
    unittest.main()
