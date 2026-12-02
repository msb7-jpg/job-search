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

ASHBY_API_TEMPLATE = "https://api.ashbyhq.com/posting-api/job-board/{slug}"


def _extract_ashby_compensation(item: dict) -> str:
    comp = item.get("compensation")
    if not isinstance(comp, dict):
        return ""
    summaries = comp.get("summaryComponents") or []
    lines: list[str] = []
    for component in summaries:
        if not isinstance(component, dict):
            continue
        label = str(component.get("label") or "Compensation").strip()
        formatted = format_salary_range(
            component.get("minValue"),
            component.get("maxValue"),
            currency=str(component.get("currencyCode") or "USD"),
            period=str(component.get("interval") or ""),
        )
        if formatted:
            lines.append(f"{label}: {formatted.removeprefix('Compensation: ')}")
    tier_summary = str(comp.get("compensationTierSummary") or "").strip()
    if tier_summary and not lines:
        lines.append(f"Compensation: {tier_summary}")
    return "\n".join(lines)


def _map_ashby_work_model(item: dict, location: str) -> WorkModelEnum:
    workplace = str(item.get("workplaceType") or "").strip().lower()
    if "hybrid" in workplace:
        return WorkModelEnum.HIBRIDO
    if "onsite" in workplace or "on-site" in workplace:
        return WorkModelEnum.PRESENCIAL
    if "remote" in workplace or item.get("isRemote") is True or "remote" in location.lower():
        return WorkModelEnum.REMOTO
    return WorkModelEnum.NAO_ESPECIFICADO


def parse_ashby_job(item: dict, tenant: AtsTenant, title_terms: list[str], apenas_remoto: bool) -> JobItem | None:
    """Converte um job do Ashby filtrando isListed: false e extraindo compensação estruturada."""
    if item.get("isListed") is False:
        return None

    title = str(item.get("title") or "").strip()
    link = str(item.get("jobUrl") or item.get("applyUrl") or "").strip()
    if not title or not link:
        return None
    if not matches_title_terms(title, title_terms):
        return None

    location = str(item.get("location") or "Remote").strip() or "Remote"
    work_model = _map_ashby_work_model(item, location)
    if apenas_remoto and work_model != WorkModelEnum.REMOTO:
        return None

    description_md = clean_html_description(str(item.get("descriptionHtml") or "")) or str(item.get("descriptionPlain") or "").strip()
    comp_text = _extract_ashby_compensation(item)
    full_description = f"{description_md}\n\n{comp_text}".strip() if comp_text else description_md

    return JobItem(
        job_id=build_deterministic_job_id(f"ashby_{tenant.slug}", str(item.get("id") or ""), link),
        provider="Ashby",
        titulo=title,
        empresa=tenant.display_name,
        localizacao=location,
        data_postagem=parse_iso_or_utc_date(str(item.get("publishedAt") or "")),
        modelo_trabalho=work_model,
        link=link,
        descricao_resumida=(description_md or title)[:300],
        descricao_completa=full_description or title,
    )


def _fetch_ashby_tenant(tenant: AtsTenant, title_terms: list[str], apenas_remoto: bool, timeout: int) -> list[JobItem]:
    url = ASHBY_API_TEMPLATE.format(slug=tenant.slug)
    response = requests.get(url, params={"includeCompensation": "true"}, headers=DEFAULT_HTTP_HEADERS, timeout=timeout)
    if response.status_code != 200:
        return []
    jobs = response.json().get("jobs") or []
    collected: list[JobItem] = []
    for raw_job in jobs:
        parsed = parse_ashby_job(raw_job, tenant, title_terms, apenas_remoto)
        if parsed is not None:
            collected.append(parsed)
    return collected


@ProviderRegistry.register
class AshbyProvider(JobProviderStrategy):
    """Provedor ATS-first para empresas no Ashby (com compensação estruturada e filtro isListed)."""

    provider_name: ClassVar[str] = "Ashby"
    badge_colors: ClassVar[tuple[str, str]] = ("#6d28d9", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        tenants = load_ats_tenants(context.settings.ats_tenants_file, "ashby")
        title_terms = extract_title_terms(context.profile)
        timeout = max(context.settings.http_timeout, 10)
        logger.info(f"🟣 [Ashby] Consultando {len(tenants)} boards Ashby...")
        collected = fetch_ats_tenants_concurrently(
            tenants,
            lambda tenant: _fetch_ashby_tenant(tenant, title_terms, context.settings.apenas_remoto, timeout),
            max_workers=context.settings.max_workers_ats,
            provider_label="Ashby",
            query_stats=context.query_stats,
        )
        logger.info(f"🟣 [Ashby] {len(collected)} vagas pré-selecionadas coletadas.")
        return collected
