"""Pipeline ingestion, evaluation persistence, and PDF/rejudge query repository."""

import json
from dataclasses import dataclass

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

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
    ext_keys: set[tuple[str, str]] = set()
    canon_keys: set[tuple[str, str]] = set()
    for url_hash, provider, external_id, canonical_key in session.execute(stmt):
        if url_hash:
            url_hashes.add(url_hash)
        prov = (provider or "").strip().lower()
        if prov and external_id:
            ext_keys.add((prov, external_id.strip()))
        if prov and canonical_key:
            canon_keys.add((prov, canonical_key))
    return KnownEvaluatedJobs(frozenset(url_hashes), frozenset(ext_keys), frozenset(canon_keys))


def _register_lookup(
    row: JobRow,
    lookups: tuple[dict[str, JobRow], dict[tuple[str, str], JobRow], dict[tuple[str, str], JobRow]],
) -> None:
    by_url, by_ext, by_canonical = lookups
    if row.url_hash:
        by_url.setdefault(row.url_hash, row)
    prov, ext = (row.provider or "").strip().lower(), (row.external_id or "").strip()
    if prov and ext:
        by_ext.setdefault((prov, ext), row)
    if prov and row.canonical_key:
        by_canonical.setdefault((prov, row.canonical_key), row)


def _prefetch_existing_jobs(
    session: Session,
    prepared: list[tuple[JobItem, str, str]],
) -> tuple[dict[str, JobRow], dict[tuple[str, str], JobRow], dict[tuple[str, str], JobRow]]:
    """Batch-load candidate existing JobRows with evaluation/application to avoid per-item N+1 queries."""
    url_hashes = list({uh for _, uh, _ in prepared if uh})
    ext_ids = list({(item.job_id or "").strip() for item, _, _ in prepared if (item.job_id or "").strip()})
    canonical_keys = list({ck for _, _, ck in prepared if ck})
    lookups: tuple[dict[str, JobRow], dict[tuple[str, str], JobRow], dict[tuple[str, str], JobRow]] = ({}, {}, {})
    cols = ((JobRow.url_hash, url_hashes), (JobRow.external_id, ext_ids), (JobRow.canonical_key, canonical_keys))

    for start in range(0, max(len(url_hashes), len(ext_ids), len(canonical_keys), 1), 300):
        filters = [col.in_(vals[start : start + 300]) for col, vals in cols if vals[start : start + 300]]
        if not filters:
            continue
        stmt = (
            select(JobRow).options(joinedload(JobRow.evaluation), joinedload(JobRow.application)).where(or_(*filters)).order_by(JobRow.id)
        )
        for row in session.scalars(stmt).unique():
            _register_lookup(row, lookups)
    return lookups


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

    prepared = [
        (
            item,
            compute_url_hash(item.link or item.job_id),
            compute_canonical_key(item.empresa, item.titulo, item.modelo_trabalho.value),
        )
        for item in items
    ]
    lookups = _prefetch_existing_jobs(session, prepared)
    by_url, by_ext, by_canonical = lookups
    new_rows: list[JobRow] = []

    for item, url_hash, canonical_key in prepared:
        provider_lower = (item.provider or "").strip().lower()
        clean_ext_id = (item.job_id or "").strip()
        existing = (
            by_url.get(url_hash)
            or (by_ext.get((provider_lower, clean_ext_id)) if provider_lower and clean_ext_id else None)
            or (by_canonical.get((provider_lower, canonical_key)) if provider_lower and canonical_key else None)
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
        new_rows.append(row)
        _register_lookup(row, lookups)
        newly_inserted.append((row, item))

    if new_rows:
        session.add_all(new_rows)
        session.flush()
    session.commit()
    return UpsertResult(newly_inserted, requeued_existing, already_evaluated)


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
        nivel = next(
            (
                lvl
                for threshold, lvl in ((85, MatchLevelEnum.EXCELENTE), (70, MatchLevelEnum.ALTO), (50, MatchLevelEnum.MEDIO))
                if score >= threshold
            ),
            MatchLevelEnum.BAIXO,
        )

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
    stmt = (
        select(JobRow)
        .options(joinedload(JobRow.evaluation))
        .join(JobEvaluationRow, JobEvaluationRow.job_id == JobRow.id)
        .where(JobEvaluationRow.llm_status == "PENDING")
    )
    rows = list(session.scalars(stmt).unique())
    return [(row, row_to_job_item(row)) for row in rows]


def get_jobs_for_pdf(session: Session) -> tuple[list[JobItem], list[JobItem]]:
    """Return (qualified, rejected) JobItems sorted by score for PDF export."""
    rows = list(session.scalars(select(JobRow).options(joinedload(JobRow.evaluation)).join(JobEvaluationRow)).unique())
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
