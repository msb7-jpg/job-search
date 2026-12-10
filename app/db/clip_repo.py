"""SQLite persistence and deduplication repository for manually clipped jobs."""

import hashlib
import json

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.db.dedup import compute_canonical_key, compute_url_hash
from app.db.orm import ApplicationRow, JobEvaluationRow, JobRow, utcnow
from app.models.job import JobItem

CLIPPER_PROVIDER = "ChromeClipper"
MANUAL_PASTE_PROVIDER = "ManualPaste"
CLIPPER_APPROVAL_REASON = "Manually clipped via Chrome Extension."


def resolve_clipped_url(raw_url: str, raw_text: str) -> tuple[str, str]:
    """Return a deterministic (url, external_id) pair, synthesizing a clip:// URL when omitted."""
    cleaned_url = (raw_url or "").strip()
    text_digest = hashlib.sha256((raw_text or "").strip().encode("utf-8")).hexdigest()[:16]
    if cleaned_url:
        return cleaned_url, compute_url_hash(cleaned_url)
    return f"clip://{text_digest}", text_digest


def _find_existing_clipped_job(
    session: Session,
    *,
    url_hash: str,
    provider: str,
    external_id: str,
    canonical_key: str,
) -> JobRow | None:
    stmt = (
        select(JobRow)
        .options(joinedload(JobRow.evaluation), joinedload(JobRow.application))
        .where(
            or_(
                JobRow.url_hash == url_hash,
                (JobRow.provider == provider) & (JobRow.external_id == external_id),
                (JobRow.provider == provider) & (JobRow.canonical_key == canonical_key),
            )
        )
        .order_by(JobRow.id)
        .limit(1)
    )
    return session.scalars(stmt).unique().first()


def _upsert_clipped_evaluation(
    session: Session,
    job_row: JobRow,
    *,
    layer1_score: int,
    matched_skills: list[str],
    missing_skills: list[str],
    llm_score: int,
    llm_reasoning: str,
    llm_status: str,
    llm_approved: bool,
) -> None:
    evaluation = job_row.evaluation
    if evaluation is None:
        evaluation = JobEvaluationRow(job_id=job_row.id)
        session.add(evaluation)
        job_row.evaluation = evaluation

    evaluation.layer1_score = layer1_score
    evaluation.matched_skills_json = json.dumps(matched_skills, ensure_ascii=False)
    evaluation.missing_skills_json = json.dumps(missing_skills, ensure_ascii=False)
    evaluation.llm_status = llm_status
    evaluation.llm_approved = llm_approved
    evaluation.llm_score = llm_score
    evaluation.llm_reasoning = llm_reasoning or CLIPPER_APPROVAL_REASON
    evaluation.discard_layer = None
    evaluation.discard_reason = None
    evaluation.evaluated_at = utcnow()


def upsert_clipped_job(
    session: Session,
    item: JobItem,
    *,
    layer1_score: int,
    matched_skills: list[str],
    missing_skills: list[str] | None = None,
    llm_score: int = 0,
    llm_reasoning: str = CLIPPER_APPROVAL_REASON,
    llm_status: str = "APPROVED",
    llm_approved: bool = True,
    application_email: str = "",
    compensation_summary: str = "",
    initial_status: str = "NEW",
) -> tuple[JobRow, bool]:
    """Insert or update a manually clipped/pasted job with advisory AI insights."""
    now = utcnow()
    url_hash = compute_url_hash(item.link or item.job_id)
    canonical_key = compute_canonical_key(item.empresa, item.titulo, item.modelo_trabalho.value)
    safe_missing = list(missing_skills or [])

    existing = _find_existing_clipped_job(
        session,
        url_hash=url_hash,
        provider=item.provider,
        external_id=item.job_id,
        canonical_key=canonical_key,
    )

    if existing is not None:
        existing.last_seen_at = now
        existing.title = item.titulo
        existing.company = item.empresa
        existing.location = item.localizacao
        existing.work_model = item.modelo_trabalho.value
        existing.seniority = item.senioridade.value
        if application_email:
            existing.application_email = application_email
        if compensation_summary:
            existing.compensation_summary = compensation_summary
        if item.descricao_completa and len(item.descricao_completa) > len(existing.description_md or ""):
            existing.description_md = item.descricao_completa
        if existing.application is None:
            existing.application = ApplicationRow(status=initial_status, updated_at=now)
        elif existing.application.status == "NEW" and initial_status == "SAVED":
            existing.application.status = "SAVED"
            existing.application.updated_at = now
        _upsert_clipped_evaluation(
            session,
            existing,
            layer1_score=layer1_score,
            matched_skills=matched_skills,
            missing_skills=safe_missing,
            llm_score=llm_score,
            llm_reasoning=llm_reasoning,
            llm_status=llm_status,
            llm_approved=llm_approved,
        )
        session.commit()
        session.refresh(existing)
        return existing, False

    row = JobRow(
        url_hash=url_hash,
        canonical_key=canonical_key,
        external_id=item.job_id,
        provider=item.provider,
        title=item.titulo,
        company=item.empresa,
        location=item.localizacao,
        work_model=item.modelo_trabalho.value,
        seniority=item.senioridade.value,
        url=item.link,
        description_md=item.descricao_completa or item.descricao_resumida or "",
        application_email=application_email,
        compensation_summary=compensation_summary,
        posted_at=item.data_postagem,
        first_seen_at=now,
        last_seen_at=now,
        scrape_run_id=None,
    )
    row.application = ApplicationRow(status=initial_status, updated_at=now)
    session.add(row)
    session.flush()
    _upsert_clipped_evaluation(
        session,
        row,
        layer1_score=layer1_score,
        matched_skills=matched_skills,
        missing_skills=safe_missing,
        llm_score=llm_score,
        llm_reasoning=llm_reasoning,
        llm_status=llm_status,
        llm_approved=llm_approved,
    )
    session.commit()
    session.refresh(row)
    return row, True
