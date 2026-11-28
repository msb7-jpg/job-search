"""Pipeline ingestion, evaluation persistence, and PDF/rejudge query repository."""

import json
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.dedup import KnownEvaluatedJobs, compute_canonical_key, compute_url_hash
from app.db.orm import ApplicationRow, JobEvaluationRow, JobRow, utcnow
from app.models.enums import MatchLevelEnum, SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.models.match import LlmEvaluation, ProfileMatch, ResumeMatch


@dataclass(frozen=True)
class UpsertResult:
    """Structured result of persisting scraped jobs from a pipeline run."""

    newly_inserted: list[tuple[JobRow, JobItem]]
    requeued_existing: list[tuple[JobRow, JobItem]]
    already_evaluated: list[JobRow]

    @property
    def to_evaluate(self) -> list[tuple[JobRow, JobItem]]:
        """Return all newly inserted and requeued jobs needing evaluation."""
        return [*self.newly_inserted, *self.requeued_existing]


def load_evaluated_job_keys(session: Session) -> KnownEvaluatedJobs:
    """Load lightweight keys of already-evaluated jobs to skip redundant HTTP enrichment."""
    stmt = (
        select(JobRow.url_hash, JobRow.provider, JobRow.external_id, JobRow.canonical_key)
        .join(JobEvaluationRow, JobEvaluationRow.job_id == JobRow.id)
        .where(JobEvaluationRow.llm_status.in_(("APPROVED", "REJECTED", "SKIPPED")))
    )
    url_hashes: set[str] = set()
    provider_external_ids: set[tuple[str, str]] = set()
    provider_canonical_keys: set[tuple[str, str]] = set()
    for url_hash, provider, external_id, canonical_key in session.execute(stmt):
        if url_hash:
            url_hashes.add(url_hash)
        provider_lower = (provider or "").strip().lower()
        if provider_lower and external_id:
            provider_external_ids.add((provider_lower, external_id.strip()))
        if provider_lower and canonical_key:
            provider_canonical_keys.add((provider_lower, canonical_key))
    return KnownEvaluatedJobs(
        url_hashes=frozenset(url_hashes),
        provider_external_ids=frozenset(provider_external_ids),
        provider_canonical_keys=frozenset(provider_canonical_keys),
    )


def _find_existing_job(
    session: Session,
    *,
    url_hash: str,
    provider: str,
    external_id: str,
    canonical_key: str,
) -> JobRow | None:
    """Find an existing job by url_hash, (provider, external_id), or (provider, canonical_key)."""
    by_url = session.scalar(select(JobRow).where(JobRow.url_hash == url_hash))
    if by_url is not None:
        return by_url

    provider_lower = (provider or "").strip().lower()
    clean_ext_id = (external_id or "").strip()
    if provider_lower and clean_ext_id:
        by_ext = session.scalar(
            select(JobRow)
            .where(func.lower(JobRow.provider) == provider_lower, JobRow.external_id == clean_ext_id)
            .order_by(JobRow.id)
            .limit(1)
        )
        if by_ext is not None:
            return by_ext

    if provider_lower and canonical_key:
        return session.scalar(
            select(JobRow)
            .where(func.lower(JobRow.provider) == provider_lower, JobRow.canonical_key == canonical_key)
            .order_by(JobRow.id)
            .limit(1)
        )
    return None


def upsert_scraped_jobs(
    session: Session,
    items: list[JobItem],
    scrape_run_id: int | None = None,
) -> UpsertResult:
    """Persist scraped jobs without cross-run duplicates, classifying new, requeued, and evaluated rows."""
    now = utcnow()
    newly_inserted: list[tuple[JobRow, JobItem]] = []
    requeued_existing: list[tuple[JobRow, JobItem]] = []
    already_evaluated: list[JobRow] = []

    for item in items:
        url_hash = compute_url_hash(item.link or item.job_id)
        canonical_key = compute_canonical_key(item.empresa, item.titulo, item.modelo_trabalho.value)
        existing = _find_existing_job(
            session,
            url_hash=url_hash,
            provider=item.provider,
            external_id=item.job_id,
            canonical_key=canonical_key,
        )

        if existing is not None:
            existing.last_seen_at = now
            if item.descricao_completa and len(item.descricao_completa) > len(existing.description_md or ""):
                existing.description_md = item.descricao_completa
            if existing.application is None:
                existing.application = ApplicationRow(status="NEW", updated_at=now)

            evaluation = existing.evaluation
            if evaluation is not None and evaluation.llm_status in ("APPROVED", "REJECTED", "SKIPPED"):
                already_evaluated.append(existing)
            else:
                requeued_existing.append((existing, item))
            continue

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
            posted_at=item.data_postagem,
            first_seen_at=now,
            last_seen_at=now,
            scrape_run_id=scrape_run_id,
        )
        row.application = ApplicationRow(status="NEW", updated_at=now)
        session.add(row)
        session.flush()
        newly_inserted.append((row, item))

    session.commit()
    return UpsertResult(
        newly_inserted=newly_inserted,
        requeued_existing=requeued_existing,
        already_evaluated=already_evaluated,
    )


def save_evaluation(
    session: Session,
    job_row: JobRow,
    item: JobItem,
    llm_status: str,
) -> None:
    """Save or update Layer 1 and Layer 2 evaluation results for a job row."""
    job_row.seniority = item.senioridade.value
    job_row.work_model = item.modelo_trabalho.value

    perfil = item.match_curriculo.perfil if item.match_curriculo else None
    avaliacao_llm = item.match_curriculo.avaliacao_llm if item.match_curriculo else None

    layer1_score = perfil.score_porcentagem if perfil else 0
    matched_skills = perfil.habilidades_compativeis if perfil else []
    llm_approved = bool(avaliacao_llm.aprovado) if avaliacao_llm else (llm_status == "APPROVED")
    llm_score = avaliacao_llm.score_llm if avaliacao_llm else 0
    llm_reasoning = avaliacao_llm.justificativa if avaliacao_llm else (item.motivo_descarte or "")

    existing_eval = job_row.evaluation
    if existing_eval is None:
        existing_eval = JobEvaluationRow(job_id=job_row.id)
        session.add(existing_eval)

    existing_eval.layer1_score = layer1_score
    existing_eval.matched_skills_json = json.dumps(matched_skills, ensure_ascii=False)
    existing_eval.missing_skills_json = "[]"
    existing_eval.llm_status = llm_status
    existing_eval.llm_approved = llm_approved
    existing_eval.llm_score = llm_score
    existing_eval.llm_reasoning = llm_reasoning
    existing_eval.discard_layer = item.camada_descarte
    existing_eval.discard_reason = item.motivo_descarte
    existing_eval.evaluated_at = utcnow()


def row_to_job_item(row: JobRow) -> JobItem:
    """Convert a JobRow + JobEvaluationRow back into a JobItem model."""
    try:
        seniority = SeniorityEnum(row.seniority)
    except ValueError:
        seniority = SeniorityEnum.NAO_ESPECIFICADO

    try:
        work_model = WorkModelEnum(row.work_model)
    except ValueError:
        work_model = WorkModelEnum.NAO_ESPECIFICADO

    evaluation = row.evaluation
    resume_match: ResumeMatch | None = None
    discard_layer: str | None = None
    discard_reason: str | None = None

    if evaluation is not None:
        skills = json.loads(evaluation.matched_skills_json or "[]")
        score = evaluation.layer1_score
        if score >= 85:
            nivel = MatchLevelEnum.EXCELENTE
        elif score >= 70:
            nivel = MatchLevelEnum.ALTO
        elif score >= 50:
            nivel = MatchLevelEnum.MEDIO
        else:
            nivel = MatchLevelEnum.BAIXO

        profile_match = ProfileMatch(
            score_porcentagem=score,
            nivel=nivel,
            habilidades_compativeis=skills,
            total_habilidades_encontradas=len(skills),
        )
        llm_eval = None
        if evaluation.llm_status in ("APPROVED", "REJECTED"):
            llm_eval = LlmEvaluation(
                aprovado=evaluation.llm_approved,
                score_llm=evaluation.llm_score,
                justificativa=evaluation.llm_reasoning,
                status=evaluation.llm_status,
            )
        resume_match = ResumeMatch(perfil=profile_match, avaliacao_llm=llm_eval)
        discard_layer = evaluation.discard_layer
        discard_reason = evaluation.discard_reason

    return JobItem(
        job_id=row.external_id,
        provider=row.provider,
        titulo=row.title,
        empresa=row.company,
        localizacao=row.location,
        data_postagem=row.posted_at,
        senioridade=seniority,
        modelo_trabalho=work_model,
        link=row.url,
        descricao_resumida=row.description_md[:300] if row.description_md else "",
        descricao_completa=row.description_md or "",
        match_curriculo=resume_match,
        camada_descarte=discard_layer,
        motivo_descarte=discard_reason,
    )


def get_pending_llm_jobs(session: Session) -> list[tuple[JobRow, JobItem]]:
    """Return all jobs with PENDING LLM status for rejudge."""
    stmt = select(JobRow).join(JobEvaluationRow, JobEvaluationRow.job_id == JobRow.id).where(JobEvaluationRow.llm_status == "PENDING")
    rows = list(session.scalars(stmt))
    return [(row, row_to_job_item(row)) for row in rows]


def get_jobs_for_pdf(session: Session) -> tuple[list[JobItem], list[JobItem]]:
    """Return (qualified, rejected) JobItems sorted by score for PDF export."""
    rows = list(session.scalars(select(JobRow).join(JobEvaluationRow)))
    qualified: list[JobItem] = []
    rejected: list[JobItem] = []

    for row in rows:
        item = row_to_job_item(row)
        evaluation = row.evaluation
        if evaluation and evaluation.llm_status == "APPROVED" and not item.camada_descarte:
            qualified.append(item)
        elif evaluation and (evaluation.llm_status in ("REJECTED", "SKIPPED") or item.camada_descarte):
            rejected.append(item)

    qualified.sort(
        key=lambda j: (
            j.match_curriculo.score_maximo if j.match_curriculo else 0,
            j.match_curriculo.avaliacao_llm.score_llm if (j.match_curriculo and j.match_curriculo.avaliacao_llm) else 0,
        ),
        reverse=True,
    )
    return qualified, rejected
