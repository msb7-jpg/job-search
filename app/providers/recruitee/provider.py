from typing import ClassVar

import requests

from app.core.logging import logger
from app.models.enums import WorkModelEnum
from app.models.job import JobItem
from app.providers.ats_common import (
    DEFAULT_HTTP_HEADERS,
    AtsTenant,
    build_deterministic_job_id,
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

RECRUITEE_API_TEMPLATE = "https://{slug}.recruitee.com/api/offers/"


def _map_recruitee_work_model(item: dict) -> WorkModelEnum:
    if item.get("remote") is True:
        return WorkModelEnum.REMOTO
    if item.get("hybrid") is True:
        return WorkModelEnum.HIBRIDO
    if item.get("on_site") is True:
        return WorkModelEnum.PRESENCIAL
    return WorkModelEnum.NAO_ESPECIFICADO


def parse_recruitee_offer(item: dict, tenant: AtsTenant, title_terms: list[str], apenas_remoto: bool) -> JobItem | None:
    """Converte uma offer do Recruitee normalizando datas não-ISO-8601 e flags de modelo."""
    title = str(item.get("title") or "").strip()
    link = str(item.get("careers_url") or item.get("careers_apply_url") or "").strip()
    if not title or not link:
        return None
    if not matches_title_terms(title, title_terms):
        return None

    work_model = _map_recruitee_work_model(item)
    if apenas_remoto and work_model != WorkModelEnum.REMOTO:
        return None

    location = str(item.get("location") or item.get("city") or "Remote").strip() or "Remote"
    desc_parts = [clean_html_description(str(item.get("description") or "")), clean_html_description(str(item.get("requirements") or ""))]
    description_md = "\n\n".join(part for part in desc_parts if part)

    salary = item.get("salary")
    if isinstance(salary, dict):
        salary_line = format_salary_range(
            salary.get("min"),
            salary.get("max"),
            currency=str(salary.get("currency") or "USD"),
            period=str(salary.get("period") or ""),
        )
        if salary_line:
            description_md = f"{description_md}\n\n{salary_line}".strip()

    return JobItem(
        job_id=build_deterministic_job_id(f"recruitee_{tenant.slug}", str(item.get("id") or ""), link),
        provider="Recruitee",
        titulo=title,
        empresa=str(item.get("company_name") or tenant.display_name).strip(),
        localizacao=location,
        data_postagem=parse_iso_or_utc_date(str(item.get("published_at") or item.get("created_at") or "")),
        modelo_trabalho=work_model,
        link=link,
        descricao_resumida=(description_md or title)[:300],
        descricao_completa=description_md or title,
    )


def _fetch_recruitee_tenant(tenant: AtsTenant, title_terms: list[str], apenas_remoto: bool, timeout: int) -> list[JobItem]:
    url = RECRUITEE_API_TEMPLATE.format(slug=tenant.slug)
    response = requests.get(url, headers=DEFAULT_HTTP_HEADERS, timeout=timeout)
    if response.status_code != 200:
        return []
    offers = response.json().get("offers") or []
    collected: list[JobItem] = []
    for raw_offer in offers:
        parsed = parse_recruitee_offer(raw_offer, tenant, title_terms, apenas_remoto)
        if parsed is not None:
            collected.append(parsed)
    return collected


@ProviderRegistry.register
class RecruiteeProvider(JobProviderStrategy):
    """Provedor ATS-first para empresas no Recruitee."""

    provider_name: ClassVar[str] = "Recruitee"
    badge_colors: ClassVar[tuple[str, str]] = ("#0284c7", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        tenants = load_ats_tenants(context.settings.ats_tenants_file, "recruitee")
        title_terms = extract_title_terms(context.profile)
        timeout = max(context.settings.http_timeout, 10)
        logger.info(f"🔷 [Recruitee] Consultando {len(tenants)} boards Recruitee...")
        collected = fetch_ats_tenants_concurrently(
            tenants,
            lambda tenant: _fetch_recruitee_tenant(tenant, title_terms, context.settings.apenas_remoto, timeout),
            max_workers=context.settings.max_workers_ats,
            provider_label="Recruitee",
            query_stats=context.query_stats,
        )
        logger.info(f"🔷 [Recruitee] {len(collected)} vagas pré-selecionadas coletadas.")
        return collected
