from typing import ClassVar

import requests

from app.core.logging import logger
from app.models.enums import WorkModelEnum
from app.models.job import JobItem
from app.providers.ats_common import (
    DEFAULT_HTTP_HEADERS,
    AtsTenant,
    clean_html_description,
    extract_title_terms,
    fetch_ats_tenants_concurrently,
    format_salary_range,
    load_ats_tenants,
    matches_title_terms,
    parse_iso_or_utc_date,
)
from app.providers.base import JobProviderStrategy, ProviderContext
from app.providers.registry import ProviderRegistry

RIPPLING_LIST_URL = "https://ats.rippling.com/api/v2/board/{slug}/jobs"
RIPPLING_DETAIL_URL = "https://ats.rippling.com/api/v2/board/{slug}/jobs/{job_uuid}"
RIPPLING_PAGE_SIZE = 20


def _extract_rippling_location(item: dict) -> tuple[str, WorkModelEnum]:
    locations = item.get("locations") or []
    names = [str(loc.get("name") or "") for loc in locations if isinstance(loc, dict) and loc.get("name")]
    loc_text = ", ".join(names) if names else str(item.get("workLocation") or "Remote")
    lower = loc_text.lower()
    if "remote" in lower or item.get("isRemote") is True:
        return loc_text or "Remote", WorkModelEnum.REMOTO
    if "hybrid" in lower:
        return loc_text, WorkModelEnum.HIBRIDO
    return loc_text or "N/A", WorkModelEnum.NAO_ESPECIFICADO


def parse_rippling_summary(item: dict, tenant: AtsTenant, title_terms: list[str], apenas_remoto: bool) -> JobItem | None:
    """Converte um item da listagem paginada do Rippling (enriquecido posteriormente em /jobs/{id})."""
    raw_uuid = str(item.get("id") or item.get("uuid") or "").strip()
    title = str(item.get("name") or item.get("title") or "").strip()
    link = str(item.get("url") or "").strip()
    if not raw_uuid or not title or not link:
        return None
    if not matches_title_terms(title, title_terms):
        return None

    location, work_model = _extract_rippling_location(item)
    if apenas_remoto and work_model != WorkModelEnum.REMOTO:
        return None

    return JobItem(
        job_id=f"rippling|{tenant.slug}|{raw_uuid}",
        provider="Rippling",
        titulo=title,
        empresa=tenant.display_name,
        localizacao=location,
        data_postagem="Recente",
        modelo_trabalho=work_model,
        link=link,
        descricao_resumida=title,
        descricao_completa="",
    )


def _fetch_rippling_tenant(tenant: AtsTenant, title_terms: list[str], apenas_remoto: bool, max_pages: int, timeout: int) -> list[JobItem]:
    collected: list[JobItem] = []
    for page in range(max_pages):
        response = requests.get(
            RIPPLING_LIST_URL.format(slug=tenant.slug),
            params={"page": page},
            headers=DEFAULT_HTTP_HEADERS,
            timeout=timeout,
        )
        if response.status_code != 200:
            break
        payload = response.json()
        items = payload.get("items") or payload.get("jobs") or []
        if not items:
            break
        for raw_job in items:
            parsed = parse_rippling_summary(raw_job, tenant, title_terms, apenas_remoto)
            if parsed is not None:
                collected.append(parsed)
        if len(items) < RIPPLING_PAGE_SIZE:
            break
    return collected


def enrich_rippling_job(job: JobItem, timeout: int) -> JobItem | None:
    """Busca o detalhe individual do Rippling para preencher descrição, salário e data de criação."""
    parts = job.job_id.split("|", 2)
    if len(parts) != 3:
        return job
    _, slug, job_uuid = parts

    try:
        response = requests.get(
            RIPPLING_DETAIL_URL.format(slug=slug, job_uuid=job_uuid),
            headers=DEFAULT_HTTP_HEADERS,
            timeout=timeout,
        )
        if response.status_code != 200:
            return job
        detail = response.json()
    except Exception as erro:
        logger.debug(f"⚠️ [Rippling] Falha ao enriquecer '{job_uuid}': {erro}")
        return job

    desc_obj = detail.get("description") if isinstance(detail.get("description"), dict) else {}
    raw_html = str(desc_obj.get("role") or desc_obj.get("company") or detail.get("description") or "")
    description_md = clean_html_description(raw_html)
    comp = detail.get("payRange") if isinstance(detail.get("payRange"), dict) else {}
    salary_line = format_salary_range(comp.get("min"), comp.get("max"), currency=str(comp.get("currency") or "USD"))

    job.data_postagem = parse_iso_or_utc_date(str(detail.get("createdAt") or ""))
    job.descricao_completa = f"{description_md}\n\n{salary_line}".strip() if salary_line else (description_md or job.titulo)
    job.descricao_resumida = (description_md or job.titulo)[:300]
    return job


@ProviderRegistry.register
class RipplingProvider(JobProviderStrategy):
    """Provedor ATS-first para Rippling (paginação base 0 + enriquecimento individual obrigatório)."""

    provider_name: ClassVar[str] = "Rippling"
    badge_colors: ClassVar[tuple[str, str]] = ("#d97706", "#ffffff")
    supports_enrichment: ClassVar[bool] = True

    def enrichment_workers(self, context: ProviderContext) -> int:
        return context.settings.max_workers_ats

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        tenants = load_ats_tenants(context.settings.ats_tenants_file, "rippling")
        title_terms = extract_title_terms(context.profile)
        max_pages = max(1, context.settings.max_paginas_boards)
        timeout = max(context.settings.http_timeout, 10)
        logger.info(f"🟡 [Rippling] Consultando {len(tenants)} boards Rippling...")
        collected = fetch_ats_tenants_concurrently(
            tenants,
            lambda tenant: _fetch_rippling_tenant(tenant, title_terms, context.settings.apenas_remoto, max_pages, timeout),
            max_workers=context.settings.max_workers_ats,
            provider_label="Rippling",
            query_stats=context.query_stats,
        )
        logger.info(f"🟡 [Rippling] {len(collected)} vagas pré-selecionadas coletadas.")
        return collected

    def enrich_job(self, job: JobItem, context: ProviderContext) -> JobItem | None:
        return enrich_rippling_job(job, timeout=max(context.settings.http_timeout, 10))
