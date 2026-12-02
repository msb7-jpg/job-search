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
    load_ats_tenants,
    matches_title_terms,
    parse_iso_or_utc_date,
)
from app.providers.base import JobProviderStrategy, ProviderContext
from app.providers.registry import ProviderRegistry

WORKABLE_API_TEMPLATE = "https://apply.workable.com/api/v1/widget/accounts/{slug}"


def _build_workable_location(item: dict) -> str:
    parts = [str(item.get(key) or "").strip() for key in ("city", "state", "country") if item.get(key)]
    if parts:
        return ", ".join(parts)
    locations = item.get("locations")
    if isinstance(locations, list) and locations and isinstance(locations[0], dict):
        first = locations[0]
        loc_parts = [str(first.get(key) or "").strip() for key in ("city", "region", "country") if first.get(key)]
        if loc_parts:
            return ", ".join(loc_parts)
    return "Remote" if item.get("telecommuting") else "N/A"


def parse_workable_job(item: dict, tenant: AtsTenant, title_terms: list[str], apenas_remoto: bool) -> JobItem | None:
    """Converte um job do widget JSON do Workable verificando telecommuting."""
    title = str(item.get("title") or "").strip()
    link = str(item.get("url") or item.get("application_url") or "").strip()
    if not title or not link:
        return None
    if not matches_title_terms(title, title_terms):
        return None

    is_remote = bool(item.get("telecommuting"))
    work_model = WorkModelEnum.REMOTO if is_remote else WorkModelEnum.NAO_ESPECIFICADO
    if apenas_remoto and not is_remote:
        return None

    location = _build_workable_location(item)
    description_md = clean_html_description(str(item.get("description") or ""))
    return JobItem(
        job_id=build_deterministic_job_id(f"workable_{tenant.slug}", str(item.get("shortcode") or ""), link),
        provider="Workable",
        titulo=title,
        empresa=tenant.display_name,
        localizacao=location,
        data_postagem=parse_iso_or_utc_date(str(item.get("published_on") or "")),
        modelo_trabalho=work_model,
        link=link,
        descricao_resumida=(description_md or title)[:300],
        descricao_completa=description_md or title,
    )


def _fetch_workable_tenant(tenant: AtsTenant, title_terms: list[str], apenas_remoto: bool, timeout: int) -> list[JobItem]:
    url = WORKABLE_API_TEMPLATE.format(slug=tenant.slug)
    response = requests.get(url, params={"details": "true"}, headers=DEFAULT_HTTP_HEADERS, timeout=timeout)
    if response.status_code != 200:
        return []
    jobs = response.json().get("jobs") or []
    collected: list[JobItem] = []
    for raw_job in jobs:
        parsed = parse_workable_job(raw_job, tenant, title_terms, apenas_remoto)
        if parsed is not None:
            collected.append(parsed)
    return collected


@ProviderRegistry.register
class WorkableProvider(JobProviderStrategy):
    """Provedor ATS-first para boards públicos do Workable (telecommuting flag)."""

    provider_name: ClassVar[str] = "Workable"
    badge_colors: ClassVar[tuple[str, str]] = ("#0f766e", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        tenants = load_ats_tenants(context.settings.ats_tenants_file, "workable")
        title_terms = extract_title_terms(context.profile)
        timeout = max(context.settings.http_timeout, 10)
        logger.info(f"🟦 [Workable] Consultando {len(tenants)} boards Workable...")
        collected = fetch_ats_tenants_concurrently(
            tenants,
            lambda tenant: _fetch_workable_tenant(tenant, title_terms, context.settings.apenas_remoto, timeout),
            max_workers=context.settings.max_workers_ats,
            provider_label="Workable",
            query_stats=context.query_stats,
        )
        logger.info(f"🟦 [Workable] {len(collected)} vagas pré-selecionadas coletadas.")
        return collected
