import io
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from pypdf import PdfWriter
from sqlalchemy import event, text
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.api.main import create_app
from app.db import ScrapeRunRow, init_db, upsert_scraped_jobs
from app.models.enums import SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.models.profile import ExperienceBullet, ExperienceEntry, MasterProfile
from app.outreach.service import generate_outreach_dm
from app.tailor.parser import MAX_RESUME_PDF_PAGES, ResumeParseError, extract_text_from_upload, parse_resume_with_llm
from app.tailor.service import generate_tailored_diff


def _make_pdf_bytes(num_pages: int) -> bytes:
    writer = PdfWriter()
    for _ in range(num_pages):
        writer.add_blank_page(width=612, height=792)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def test_init_db_creates_performance_indexes(tmp_path: Path) -> None:
    engine = init_db(tmp_path / "perf_idx.db")
    with engine.connect() as conn:
        job_indexes = {row[1] for row in conn.execute(text("PRAGMA index_list(jobs)"))}
        eval_indexes = {row[1] for row in conn.execute(text("PRAGMA index_list(job_evaluations)"))}

    assert {"ix_jobs_last_seen_at", "ix_jobs_provider_external_id", "ix_jobs_provider_canonical_key"}.issubset(job_indexes)
    assert {"ix_job_evaluations_layer1_score", "ix_job_evaluations_llm_score"}.issubset(eval_indexes)


def test_upsert_scraped_jobs_batches_queries_without_n_plus_one(tmp_path: Path) -> None:
    engine = init_db(tmp_path / "perf_upsert.db")
    items = [
        JobItem(
            job_id=f"ext-{idx}",
            provider="linkedin",
            titulo=f"Python Engineer {idx}",
            empresa=f"Acme {idx}",
            localizacao="Remoto",
            data_postagem="2026-11-28",
            senioridade=SeniorityEnum.JUNIOR,
            modelo_trabalho=WorkModelEnum.REMOTO,
            link=f"https://example.com/jobs/{idx}",
            descricao_completa="Python FastAPI",
        )
        for idx in range(25)
    ]

    with Session(engine) as session:
        upsert_scraped_jobs(session, items)

        select_count = 0

        def _count_selects(_conn, _cursor, statement, _parameters, _context, _executemany) -> None:
            nonlocal select_count
            if statement.lstrip().upper().startswith("SELECT"):
                select_count += 1

        event.listen(engine, "before_cursor_execute", _count_selects)
        try:
            res = upsert_scraped_jobs(session, items)
        finally:
            event.remove(engine, "before_cursor_execute", _count_selects)

    assert len(res.requeued_existing) == 25
    assert select_count <= 3


def test_run_logs_tail_parameter_limits_returned_lines(tmp_path: Path) -> None:
    engine = init_db(tmp_path / "perf_logs.db")
    with Session(engine) as session:
        run_row = ScrapeRunRow(status="COMPLETED", logs_text="\n".join(f"line-{idx}" for idx in range(10)))
        session.add(run_row)
        session.commit()
        run_id = run_row.id

    app = create_app()

    def _override_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_db_session] = _override_session
    client = TestClient(app)
    resp = client.get(f"/api/runs/{run_id}/logs?tail=3")
    assert resp.status_code == 200
    assert resp.json()["logs"] == ["line-7", "line-8", "line-9"]


def test_llm_call_sites_enforce_max_tokens_and_profile_cap(monkeypatch: pytest.MonkeyPatch) -> None:
    captured_payloads: list[dict] = []

    def _fake_post(*, base_url: str, api_key: str, payload: dict, timeout: int) -> str:
        captured_payloads.append(payload)
        user_content = payload["messages"][1]["content"]
        if "RAW RESUME" in user_content:
            return json.dumps({"profile": {"version": "v1", "identity": {"full_name": "Ana"}, "experiences": []}})
        if "TARGET ROLE" in user_content:
            return "Olá! Tenho experiência sólida com Python e FastAPI."
        return json.dumps({"language": "en", "headline": "Backend", "tailored_summary": "Summary"})

    monkeypatch.setattr("app.tailor.service.post_chat_completion", _fake_post)
    monkeypatch.setattr("app.tailor.parser.post_chat_completion", _fake_post)
    monkeypatch.setattr("app.outreach.service.post_chat_completion", _fake_post)

    profile = MasterProfile(
        default_summary="S" * 1800,
        experiences=[
            ExperienceEntry(
                id=f"exp_{idx}",
                company=f"Company {idx}",
                role="Backend Engineer",
                bullets=[ExperienceBullet(id=f"exp_{idx}_{b_idx}", text="B" * 450) for b_idx in range(10)],
            )
            for idx in range(5)
        ],
    )

    generate_tailored_diff(profile=profile, job_title="Backend", company="Acme", description_md="Python FastAPI")
    parse_resume_with_llm("Python developer resume text")
    generate_outreach_dm(
        job_title="Backend",
        company="Acme",
        description_md="Python FastAPI",
        recruiter_linkedin_url="https://www.linkedin.com/in/maria-silva-1234/",
        profile=profile,
    )

    assert len(captured_payloads) == 3
    assert all(isinstance(payload.get("max_tokens"), int) and payload["max_tokens"] > 0 for payload in captured_payloads)
    tailor_user_msg = captured_payloads[0]["messages"][1]["content"]
    assert len(tailor_user_msg) <= 15_000


def test_master_profile_schema_and_two_page_pdf_cap(tmp_path: Path) -> None:
    with pytest.raises(ValidationError):
        MasterProfile(default_summary="x" * 2001)

    with pytest.raises(ResumeParseError) as exc_info:
        extract_text_from_upload("cv.pdf", _make_pdf_bytes(MAX_RESUME_PDF_PAGES + 1))
    assert exc_info.value.status_code == 400

    app = create_app()
    client = TestClient(app)
    resp = client.post(
        "/api/profile/parse",
        files={"file": ("cv.pdf", _make_pdf_bytes(3), "application/pdf")},
    )
    assert resp.status_code == 400
    assert "2 páginas" in resp.json()["detail"]
