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
    parse_ms_timestamp,
)
from app.providers.base import JobProviderStrategy, ProviderContext
from app.providers.registry import ProviderRegistry

LEVER_US_URL = "https://api.lever.co/v0/postings/{slug}"
LEVER_EU_URL = "https://api.eu.lever.co/v0/postings/{slug}"


def _map_lever_work_model(workplace_type: str, location: str) -> WorkModelEnum:
    combined = f"{workplace_type} {location}".lower()
    if "remote" in combined:
        return WorkModelEnum.REMOTO
    if "hybrid" in combined:
        return WorkModelEnum.HIBRIDO
    if "onsite" in combined or "on-site" in combined:
        return WorkModelEnum.PRESENCIAL
    return WorkModelEnum.NAO_ESPECIFICADO


def _build_lever_description(item: dict) -> str:
    parts: list[str] = []
    if item.get("description"):
        parts.append(clean_html_description(str(item["description"])))
    elif item.get("descriptionPlain"):
        parts.append(str(item["descriptionPlain"]).strip())

    for section in item.get("lists") or []:
        if not isinstance(section, dict):
            continue
        heading = str(section.get("text") or "").strip()
        content_md = clean_html_description(str(section.get("content") or ""))
        if heading or content_md:
            parts.append(f"## {heading}\n{content_md}".strip() if heading else content_md)

    salary = item.get("salaryRange")
    if isinstance(salary, dict):
        salary_line = format_salary_range(
            salary.get("min"),
            salary.get("max"),
            currency=str(salary.get("currency") or "USD"),
            period=str(salary.get("interval") or "year"),
        )
        if salary_line:
            parts.append(salary_line)

    return "\n\n".join(part for part in parts if part)


def parse_lever_job(item: dict, tenant: AtsTenant, title_terms: list[str], apenas_remoto: bool) -> JobItem | None:
    """Converte um posting JSON da API do Lever em JobItem."""
    title = str(item.get("text") or "").strip()
    link = str(item.get("hostedUrl") or item.get("applyUrl") or "").strip()
    if not title or not link:
        return None
    if not matches_title_terms(title, title_terms):
        return None

    raw_categories = item.get("categories")
    categories = raw_categories if isinstance(raw_categories, dict) else {}
    location = str(categories.get("location") or "Remote").strip() or "Remote"
    work_model = _map_lever_work_model(str(item.get("workplaceType") or ""), location)
    if apenas_remoto and work_model != WorkModelEnum.REMOTO:
        return None

    description_md = _build_lever_description(item)
    return JobItem(
        job_id=build_deterministic_job_id(f"lever_{tenant.slug}", str(item.get("id") or ""), link),
        provider="Lever",
        titulo=title,
        empresa=tenant.display_name,
        localizacao=location,
        data_postagem=parse_ms_timestamp(item.get("createdAt")),
        modelo_trabalho=work_model,
        link=link,
        descricao_resumida=(description_md or title)[:300],
        descricao_completa=description_md or title,
    )


def _fetch_lever_tenant(tenant: AtsTenant, title_terms: list[str], apenas_remoto: bool, timeout: int) -> list[JobItem]:
    response = requests.get(
        LEVER_US_URL.format(slug=tenant.slug),
        params={"mode": "json"},
        headers=DEFAULT_HTTP_HEADERS,
        timeout=timeout,
    )
    if response.status_code == 404:
        response = requests.get(
            LEVER_EU_URL.format(slug=tenant.slug),
            params={"mode": "json"},
            headers=DEFAULT_HTTP_HEADERS,
            timeout=timeout,
        )
    if response.status_code != 200:
        return []

    raw_items = response.json()
    if not isinstance(raw_items, list):
        return []

    collected: list[JobItem] = []
    for raw_job in raw_items:
        parsed = parse_lever_job(raw_job, tenant, title_terms, apenas_remoto)
        if parsed is not None:
            collected.append(parsed)
    return collected


@ProviderRegistry.register
class LeverProvider(JobProviderStrategy):
    """Provedor ATS-first para Lever com fallback automático do host US para EU (.eu.lever.co)."""

    provider_name: ClassVar[str] = "Lever"
    badge_colors: ClassVar[tuple[str, str]] = ("#0369a1", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        tenants = load_ats_tenants(context.settings.ats_tenants_file, "lever")
        title_terms = extract_title_terms(context.profile)
        timeout = max(context.settings.http_timeout, 10)
        logger.info(f"⚙️ [Lever] Consultando {len(tenants)} boards Lever (US + EU fallback)...")
        collected = fetch_ats_tenants_concurrently(
            tenants,
            lambda tenant: _fetch_lever_tenant(tenant, title_terms, context.settings.apenas_remoto, timeout),
            max_workers=context.settings.max_workers_ats,
            provider_label="Lever",
            query_stats=context.query_stats,
        )
        logger.info(f"⚙️ [Lever] {len(collected)} vagas pré-selecionadas coletadas.")
        return collected
