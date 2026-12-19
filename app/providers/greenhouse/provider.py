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

GREENHOUSE_API_TEMPLATE = "https://boards-api.greenhouse.io/v1/boards/{slug}/jobs"


def _infer_greenhouse_work_model(location_name: str, title: str) -> WorkModelEnum:
    text = f"{location_name} {title}".lower()
    if any(token in text for token in ("remote", "remoto", "home based", "home-based", "work from home", "anywhere")):
        return WorkModelEnum.REMOTO
    if "hybrid" in text or "híbrido" in text:
        return WorkModelEnum.HIBRIDO
    return WorkModelEnum.NAO_ESPECIFICADO


def parse_greenhouse_job(item: dict, tenant: AtsTenant, title_terms: list[str], apenas_remoto: bool) -> JobItem | None:
    """Converte uma vaga da API JSON do Greenhouse tratando HTML duplamente codificado."""
    title = str(item.get("title") or "").strip()
    link = str(item.get("absolute_url") or "").strip()
    if not title or not link:
        return None
    if not matches_title_terms(title, title_terms):
        return None

    raw_loc = item.get("location")
    loc_obj = raw_loc if isinstance(raw_loc, dict) else {}
    location = str(loc_obj.get("name") or "Remote").strip() or "Remote"
    work_model = _infer_greenhouse_work_model(location, title)
    if apenas_remoto and work_model != WorkModelEnum.REMOTO:
        return None

    description_md = clean_html_description(str(item.get("content") or ""), unescape_twice=True)
    pub_date = parse_iso_or_utc_date(str(item.get("first_published") or item.get("updated_at") or ""))

    return JobItem(
        job_id=build_deterministic_job_id(f"greenhouse_{tenant.slug}", str(item.get("id") or ""), link),
        provider="Greenhouse",
        titulo=title,
        empresa=tenant.display_name,
        localizacao=location,
        data_postagem=pub_date,
        modelo_trabalho=work_model,
        link=link,
        descricao_resumida=(description_md or title)[:300],
        descricao_completa=description_md or title,
    )


def _fetch_greenhouse_tenant(tenant: AtsTenant, title_terms: list[str], apenas_remoto: bool, timeout: int) -> list[JobItem]:
    url = GREENHOUSE_API_TEMPLATE.format(slug=tenant.slug)
    response = requests.get(url, params={"content": "true"}, headers=DEFAULT_HTTP_HEADERS, timeout=timeout)
    if response.status_code != 200:
        return []
    jobs = response.json().get("jobs") or []
    parsed_list: list[JobItem] = []
    for raw_job in jobs:
        parsed = parse_greenhouse_job(raw_job, tenant, title_terms, apenas_remoto)
        if parsed is not None:
            parsed_list.append(parsed)
    return parsed_list


@ProviderRegistry.register
class GreenhouseProvider(JobProviderStrategy):
    """Provedor ATS-first para empresas hospedadas no Greenhouse Boards API."""

    provider_name: ClassVar[str] = "Greenhouse"
    badge_colors: ClassVar[tuple[str, str]] = ("#16a34a", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        tenants = load_ats_tenants(context.settings.ats_tenants_file, "greenhouse")
        title_terms = extract_title_terms(context.profile)
        timeout = max(context.settings.http_timeout, 10)
        logger.info(f"🌿 [Greenhouse] Consultando {len(tenants)} boards Greenhouse...")
        collected = fetch_ats_tenants_concurrently(
            tenants,
            lambda tenant: _fetch_greenhouse_tenant(tenant, title_terms, context.settings.apenas_remoto, timeout),
            max_workers=context.settings.max_workers_ats,
            provider_label="Greenhouse",
            query_stats=context.query_stats,
        )
        logger.info(f"🌿 [Greenhouse] {len(collected)} vagas pré-selecionadas coletadas.")
        return collected
