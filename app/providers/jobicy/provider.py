from typing import ClassVar

import requests

from app.core.logging import logger
from app.models.enums import SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.providers.ats_common import (
    DEFAULT_HTTP_HEADERS,
    build_deterministic_job_id,
    clean_html_description,
    extract_title_terms,
    format_salary_range,
    matches_title_terms,
    parse_iso_or_utc_date,
)
from app.providers.base import JobProviderStrategy, ProviderContext
from app.providers.registry import ProviderRegistry

JOBICY_API_URL = "https://jobicy.com/api/v2/remote-jobs"


def _map_jobicy_seniority(raw_level: str | None) -> SeniorityEnum:
    text = (raw_level or "").strip().lower()
    if any(token in text for token in ("junior", "entry", "intern")):
        return SeniorityEnum.JUNIOR
    if "mid" in text:
        return SeniorityEnum.PLENO
    if any(token in text for token in ("senior", "lead", "director")):
        return SeniorityEnum.SENIOR
    return SeniorityEnum.NAO_ESPECIFICADO


def parse_jobicy_job(item: dict, title_terms: list[str], seniority_filter: str) -> JobItem | None:
    """Converte um registro JSON da API v2 do Jobicy em JobItem."""
    title = str(item.get("jobTitle") or "").strip()
    link = str(item.get("url") or "").strip()
    if not title or not link:
        return None

    industries = [str(ind) for ind in (item.get("jobIndustry") or []) if ind]
    if not matches_title_terms(title, title_terms, extra_text=" ".join(industries)):
        return None

    seniority = _map_jobicy_seniority(item.get("jobLevel"))
    if seniority_filter == "JUNIOR" and seniority in (SeniorityEnum.PLENO, SeniorityEnum.SENIOR):
        return None

    company = str(item.get("companyName") or "N/A").strip() or "N/A"
    location = str(item.get("jobGeo") or "Remote Worldwide").strip() or "Remote Worldwide"
    description_md = clean_html_description(str(item.get("jobDescription") or item.get("jobExcerpt") or ""))
    salary_line = format_salary_range(
        item.get("annualSalaryMin"),
        item.get("annualSalaryMax"),
        currency=str(item.get("salaryCurrency") or "USD"),
        period="year",
    )
    full_description = f"{description_md}\n\n{salary_line}".strip() if salary_line else description_md

    return JobItem(
        job_id=build_deterministic_job_id("jobicy", str(item.get("id") or ""), link),
        provider="Jobicy",
        titulo=title,
        empresa=company,
        localizacao=location,
        data_postagem=parse_iso_or_utc_date(str(item.get("pubDate") or "")),
        senioridade=seniority,
        modelo_trabalho=WorkModelEnum.REMOTO,
        link=link,
        descricao_resumida=str(item.get("jobExcerpt") or description_md or title)[:300],
        descricao_completa=full_description,
    )


def _fetch_jobicy_feed(
    *,
    tag: str | None,
    title_terms: list[str],
    seniority_filter: str,
    timeout: int,
) -> tuple[list[JobItem], str]:
    params: dict[str, str | int] = {"count": 50}
    if tag:
        params["tag"] = tag
    try:
        response = requests.get(JOBICY_API_URL, params=params, headers=DEFAULT_HTTP_HEADERS, timeout=timeout)
        if response.status_code != 200:
            logger.warning(f"⚠️ [Jobicy] Status {response.status_code} ao consultar API (tag={tag or 'general'}).")
            return [], "ERROR"
        payload = response.json()
    except Exception as erro:
        logger.warning(f"⚠️ [Jobicy] Erro na requisição (tag={tag or 'general'}): {erro}")
        return [], "ERROR"

    collected: list[JobItem] = []
    for raw_job in payload.get("jobs") or []:
        parsed = parse_jobicy_job(raw_job, title_terms, seniority_filter)
        if parsed is not None:
            collected.append(parsed)
    return collected, "OK"


@ProviderRegistry.register
class JobicyProvider(JobProviderStrategy):
    """Provedor para vagas remotas recentes via API v2 do Jobicy (janela de 7 dias)."""

    provider_name: ClassVar[str] = "Jobicy"
    badge_colors: ClassVar[tuple[str, str]] = ("#2563eb", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        logger.info("🌐 [Jobicy] Consultando API v2 do Jobicy...")
        title_terms = extract_title_terms(context.profile)
        timeout = max(context.settings.http_timeout, 10)
        primary_tag = (context.profile.primary_skill or "").strip().lower()
        tags_to_query: list[str | None] = [primary_tag, None] if primary_tag else [None]
        collected: list[JobItem] = []

        for tag in tags_to_query:
            batch, status = _fetch_jobicy_feed(
                tag=tag,
                title_terms=title_terms,
                seniority_filter=context.settings.senioridade_filtro,
                timeout=timeout,
            )
            collected.extend(batch)
            if context.query_stats is not None:
                label = f"tag:{tag}" if tag else "general_feed"
                context.query_stats.record("board", label, len(batch), provider="Jobicy", status=status)

        logger.info(f"🌐 [Jobicy] {len(collected)} vagas pré-selecionadas coletadas.")
        return collected
