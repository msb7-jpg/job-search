import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.api.main import create_app
from app.db import ScrapeRunRow, init_db, save_evaluation, save_scrape_query_stats, update_application_status, upsert_scraped_jobs
from app.models.enums import SeniorityEnum, WorkModelEnum
from app.models.job import JobItem


def _build_job(job_id: str, title: str, discard_layer: str | None = None) -> JobItem:
    return JobItem(
        job_id=job_id,
        provider="Gupy",
        titulo=title,
        empresa="RunTestCo",
        localizacao="Remote",
        senioridade=SeniorityEnum.JUNIOR,
        modelo_trabalho=WorkModelEnum.REMOTO,
        link=f"https://example.com/run-jobs/{job_id}",
        descricao_completa="Python FastAPI SQLite",
        camada_descarte=discard_layer,
        motivo_descarte="Filtered out" if discard_layer else None,
    )


class TestApiRunsAndScoping(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "runs_api.db"
        self.engine = init_db(self.db_path)

        with Session(self.engine) as session:
            run_completed = ScrapeRunRow(
                status="COMPLETED",
                providers_json='["Gupy", "LinkedIn"]',
                total_fetched=4,
                total_new=4,
                total_approved=3,
                total_rejected=1,
                config_snapshot_json='{"senioridade_filtro": "JUNIOR", "apenas_remoto": true, "queries_jobs": ["Python"]}',
            )
            run_other = ScrapeRunRow(status="COMPLETED")
            run_active = ScrapeRunRow(status="RUNNING")
            session.add_all([run_completed, run_other, run_active])
            session.commit()

            self.run_completed_id = run_completed.id
            self.run_other_id = run_other.id
            self.run_active_id = run_active.id
            save_scrape_query_stats(
                session,
                self.run_completed_id,
                {("jobs", "LinkedIn", "Python", "Remote"): (12, "OK")},
            )

            pairs_one = upsert_scraped_jobs(
                session,
                [
                    _build_job("r1-rej", "Rejected Run 1", "Camada 1 - Score de Keywords"),
                    _build_job("r1-new", "Untriaged Run 1"),
                    _build_job("r1-saved", "Saved Run 1"),
                    _build_job("r1-applied", "Applied Run 1"),
                ],
                scrape_run_id=self.run_completed_id,
            ).to_evaluate
            save_evaluation(session, pairs_one[0][0], pairs_one[0][1], llm_status="SKIPPED")
            save_evaluation(session, pairs_one[1][0], pairs_one[1][1], llm_status="APPROVED")
            save_evaluation(session, pairs_one[2][0], pairs_one[2][1], llm_status="APPROVED")
            save_evaluation(session, pairs_one[3][0], pairs_one[3][1], llm_status="APPROVED")
            session.commit()

            self.saved_job_id = pairs_one[2][0].id
            self.applied_job_id = pairs_one[3][0].id
            update_application_status(session, self.saved_job_id, "SAVED")
            update_application_status(session, self.applied_job_id, "APPLIED")

            pairs_two = upsert_scraped_jobs(
                session,
                [_build_job("r2-rej", "Rejected Run 2", "LLM Judge Semântico (IA)")],
                scrape_run_id=self.run_other_id,
            ).to_evaluate
            save_evaluation(session, pairs_two[0][0], pairs_two[0][1], llm_status="REJECTED")
            session.commit()

        self.app = create_app()

        def _override_db():
            with Session(self.engine) as session:
                yield session

        self.app.dependency_overrides[get_db_session] = _override_db
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self.app.dependency_overrides.clear()
        self.engine.dispose()
        self.tmp_dir.cleanup()

    def test_filter_jobs_by_scrape_run_id(self) -> None:
        resp_one = self.client.get(f"/api/jobs?scrape_run_id={self.run_completed_id}&llm_status=REJECTED,SKIPPED")
        self.assertEqual(resp_one.status_code, 200)
        payload_one = resp_one.json()
        self.assertEqual(payload_one["total"], 1)
        self.assertEqual(payload_one["items"][0]["title"], "Rejected Run 1")

        resp_two = self.client.get(f"/api/jobs?scrape_run_id={self.run_other_id}&llm_status=REJECTED,SKIPPED")
        self.assertEqual(resp_two.status_code, 200)
        payload_two = resp_two.json()
        self.assertEqual(payload_two["total"], 1)
        self.assertEqual(payload_two["items"][0]["title"], "Rejected Run 2")

    def test_delete_run_200_preserves_active_applications(self) -> None:
        resp = self.client.delete(f"/api/runs/{self.run_completed_id}")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(
            resp.json(),
            {
                "id": self.run_completed_id,
                "deleted_jobs": 2,
                "preserved_jobs": 2,
            },
        )

        # Run is gone
        logs_resp = self.client.get(f"/api/runs/{self.run_completed_id}/logs")
        self.assertEqual(logs_resp.status_code, 404)

        # Active applications remain intact
        saved_resp = self.client.get(f"/api/jobs/{self.saved_job_id}")
        applied_resp = self.client.get(f"/api/jobs/{self.applied_job_id}")
        self.assertEqual(saved_resp.status_code, 200)
        self.assertEqual(saved_resp.json()["application"]["status"], "SAVED")
        self.assertEqual(applied_resp.status_code, 200)
        self.assertEqual(applied_resp.json()["application"]["status"], "APPLIED")

        # Run-scoped query now returns 0 items
        scoped = self.client.get(f"/api/jobs?scrape_run_id={self.run_completed_id}")
        self.assertEqual(scoped.status_code, 200)
        self.assertEqual(scoped.json()["total"], 0)

    def test_delete_run_404_and_409(self) -> None:
        missing = self.client.delete("/api/runs/999999")
        self.assertEqual(missing.status_code, 404)

        conflict = self.client.delete(f"/api/runs/{self.run_active_id}")
        self.assertEqual(conflict.status_code, 409)

        # Running run still exists
        logs_resp = self.client.get(f"/api/runs/{self.run_active_id}/logs")
        self.assertEqual(logs_resp.status_code, 200)

    def test_get_run_details_endpoint(self) -> None:
        resp = self.client.get(f"/api/runs/{self.run_completed_id}/details")
        self.assertEqual(resp.status_code, 200)
        payload = resp.json()
        self.assertEqual(payload["config_snapshot"]["senioridade_filtro"], "JUNIOR")
        self.assertEqual(payload["config_snapshot"]["queries_jobs"], ["Python"])
        self.assertEqual(len(payload["query_stats"]), 1)
        self.assertEqual(payload["query_stats"][0]["provider"], "LinkedIn")
        self.assertEqual(payload["query_stats"][0]["location"], "Remote")
        self.assertEqual(payload["provider_stats"][0]["provider"], "Gupy")
        self.assertEqual(payload["provider_stats"][0]["approved"], 3)
        self.assertEqual(payload["provider_stats"][0]["c1_skipped"], 1)

        missing = self.client.get("/api/runs/999999/details")
        self.assertEqual(missing.status_code, 404)


if __name__ == "__main__":
    unittest.main()
