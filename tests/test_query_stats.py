from collections.abc import Generator
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.api.main import app
from app.core.config import Settings
from app.db import (
    ScrapeQueryStatRow,
    ScrapeRunRow,
    get_query_stats_summary,
    init_db,
    save_scrape_query_stats,
)
from app.models.job import JobItem
from app.profiles.predefined import DEFAULT_PROFILE
from app.providers.base import ProviderContext, QueryStatsCollector, record_title_term_stats


@pytest.fixture
def db_session(tmp_path: Path) -> Generator[Session]:
    engine = init_db(tmp_path / "test_query_stats.db")
    with Session(engine) as session:
        yield session


def test_query_stats_persistence_aggregation_and_cascade(db_session: Session) -> None:
    assert get_query_stats_summary(db_session) == []

    run_one = ScrapeRunRow(started_at=datetime.now(UTC), status="COMPLETED")
    run_two = ScrapeRunRow(started_at=datetime.now(UTC), status="COMPLETED")
    db_session.add_all([run_one, run_two])
    db_session.commit()

    save_scrape_query_stats(
        db_session,
        run_one.id,
        {
            ("jobs", "LinkedIn", "Python FastAPI", "Brazil"): (4, "OK"),
            ("jobs", "LinkedIn", "Python FastAPI", "Remote"): (6, "TRUNCATED"),
            ("ats", "Gupy", "React", ""): (4, "OK"),
            ("board", "Ashby", "linear", ""): (2, "OK"),
        },
    )
    save_scrape_query_stats(
        db_session,
        run_two.id,
        {
            ("jobs", "LinkedIn", "Python FastAPI", "Brazil"): (15, "OK"),
            ("inhire", "InHire", "fullstack", ""): (6, "OK"),
        },
    )

    summary = {(row.target, row.query_text): row for row in get_query_stats_summary(db_session)}
    assert summary[("jobs", "Python FastAPI")].avg_found == 12.5
    assert summary[("jobs", "Python FastAPI")].total_found == 25
    assert summary[("jobs", "Python FastAPI")].run_count == 2
    assert summary[("ats", "React")].avg_found == 4.0
    assert summary[("inhire", "fullstack")].total_found == 6
    assert ("board", "linear") not in summary

    db_session.delete(run_one)
    db_session.commit()

    remaining = list(db_session.scalars(select(ScrapeQueryStatRow)))
    assert len(remaining) == 2
    summary_after = {(row.target, row.query_text): row for row in get_query_stats_summary(db_session)}
    assert summary_after[("jobs", "Python FastAPI")].avg_found == 15.0
    assert summary_after[("jobs", "Python FastAPI")].run_count == 1
    assert ("ats", "React") not in summary_after


def test_collector_and_title_term_stats_aggregate_across_providers() -> None:
    collector = QueryStatsCollector()
    context = ProviderContext(settings=Settings(), profile=DEFAULT_PROFILE, query_stats=collector)

    inhire_jobs = [
        JobItem(
            job_id="inhire-1",
            titulo="Senior Fullstack Engineer",
            empresa="Acme",
            localizacao="Remote",
            link="https://example.com/1",
            data_postagem="2026-11-28",
            provider="InHire",
        )
    ]
    fullstack_jobs = [
        JobItem(
            job_id="fullstack-1",
            titulo="Fullstack Python Developer",
            empresa="FullStack",
            localizacao="Remote",
            link="https://example.com/2",
            data_postagem="2026-11-28",
            provider="FullStack",
        )
    ]

    record_title_term_stats(context, ["fullstack", "python", "FULLSTACK"], inhire_jobs, provider="InHire")
    record_title_term_stats(context, ["fullstack", "python"], fullstack_jobs, provider="FullStack")

    snap = collector.snapshot()
    assert snap[("inhire", "InHire", "fullstack", "")] == (1, "OK")
    assert snap[("inhire", "FullStack", "fullstack", "")] == (1, "OK")
    assert snap[("inhire", "FullStack", "python", "")] == (1, "OK")


def test_api_get_query_stats_endpoint(db_session: Session) -> None:
    run = ScrapeRunRow(started_at=datetime.now(UTC), status="COMPLETED")
    db_session.add(run)
    db_session.commit()
    save_scrape_query_stats(db_session, run.id, {("jobs", "LinkedIn", "Python", "Remote"): (8, "OK")})

    app.dependency_overrides[get_db_session] = lambda: db_session
    try:
        client = TestClient(app)
        response = client.get("/api/config/query-stats")
        assert response.status_code == 200
        data = response.json()
        assert data == {
            "stats": [
                {
                    "target": "jobs",
                    "query_text": "Python",
                    "avg_found": 8.0,
                    "total_found": 8,
                    "run_count": 1,
                }
            ]
        }
    finally:
        app.dependency_overrides.clear()
