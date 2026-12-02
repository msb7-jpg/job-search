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
    parse_ms_timestamp,
)
from app.providers.base import JobProviderStrategy, ProviderContext
from app.providers.registry import ProviderRegistry

HIMALAYAS_API_URL = "https://himalayas.app/jobs/api"
HIMALAYAS_SEARCH_URL = "https://himalayas.app/jobs/api/search"
HIMALAYAS_PAGE_SIZE = 20
HIMALAYAS_MAX_SEARCH_TERMS = 4


def _map_himalayas_seniority(raw_seniority: object) -> SeniorityEnum:
    text = " ".join(str(item) for item in raw_seniority).lower() if isinstance(raw_seniority, list) else str(raw_seniority or "").lower()
    if any(token in text for token in ("entry", "junior", "intern", "graduate")):
        return SeniorityEnum.JUNIOR
    if "mid" in text:
        return SeniorityEnum.PLENO
    if any(token in text for token in ("senior", "lead", "staff", "principal", "director")):
        return SeniorityEnum.SENIOR
    return SeniorityEnum.NAO_ESPECIFICADO


def _build_himalayas_location(item: dict) -> str:
    locations = item.get("locationRestrictions") or []
    if isinstance(locations, list) and locations:
        return f"Remote ({', '.join(str(loc) for loc in locations[:4])})"
    timezones = item.get("timezoneRestrictions") or []
    if isinstance(timezones, list) and timezones:
        return f"Remote (TZ: {', '.join(str(tz) for tz in timezones[:3])})"
    return "Remote Worldwide"


def parse_himalayas_job(item: dict, title_terms: list[str], seniority_filter: str) -> JobItem | None:
    """Converte um registro JSON da API do Himalayas em JobItem normalizado."""
    title = str(item.get("title") or "").strip()
    link = str(item.get("applicationLink") or item.get("guid") or "").strip()
    if not title or not link:
        return None

    categories = [str(cat) for cat in (item.get("categories") or []) if cat]
    if not matches_title_terms(title, title_terms, extra_text=" ".join(categories)):
        return None

    seniority = _map_himalayas_seniority(item.get("seniority"))
    if seniority_filter == "JUNIOR" and seniority in (SeniorityEnum.PLENO, SeniorityEnum.SENIOR):
        return None

    company = str(item.get("companyName") or "N/A").strip() or "N/A"
    location = _build_himalayas_location(item)
    salary_line = format_salary_range(
        item.get("minSalary"),
        item.get("maxSalary"),
        currency=str(item.get("currency") or "USD"),
        period="year",
    )
    description_md = clean_html_description(str(item.get("description") or item.get("excerpt") or ""))
    meta_lines = [line for line in [salary_line, f"Source: Himalayas ({link})"] if line]
    full_description = f"{description_md}\n\n" + "\n".join(meta_lines) if description_md else "\n".join(meta_lines)

    return JobItem(
        job_id=build_deterministic_job_id("himalayas", str(item.get("guid") or ""), link),
        provider="Himalayas",
        titulo=title,
        empresa=company,
        localizacao=location,
        data_postagem=parse_ms_timestamp(item.get("pubDate")),
        senioridade=seniority,
        modelo_trabalho=WorkModelEnum.REMOTO,
        link=link,
        descricao_resumida=str(item.get("excerpt") or description_md or title)[:300],
        descricao_completa=full_description,
    )


def _build_himalayas_search_terms(context: ProviderContext) -> list[str]:
    candidates = [context.profile.primary_skill or "", *context.profile.queries_ats]
    seen: set[str] = set()
    terms: list[str] = []
    for raw in candidates:
        clean = raw.strip()
        lowered = clean.lower()
        if clean and lowered not in seen:
            seen.add(lowered)
            terms.append(clean)
        if len(terms) >= HIMALAYAS_MAX_SEARCH_TERMS:
            break
    return terms


def _fetch_himalayas_pages(
    *,
    url: str,
    query_term: str | None,
    max_pages: int,
    title_terms: list[str],
    seniority_filter: str,
    timeout: int,
) -> tuple[list[JobItem], str]:
    collected: list[JobItem] = []
    status = "OK"
    for page_index in range(max_pages):
        params: dict[str, str | int] = (
            {"q": query_term, "page": page_index + 1}
            if query_term
            else {"limit": HIMALAYAS_PAGE_SIZE, "offset": page_index * HIMALAYAS_PAGE_SIZE}
        )
        try:
            response = requests.get(url, params=params, headers=DEFAULT_HTTP_HEADERS, timeout=timeout)
            if response.status_code != 200:
                logger.warning(f"⚠️ [Himalayas] Status {response.status_code} na página {page_index + 1} (q={query_term or 'feed'})")
                status = "TRUNCATED" if collected else "ERROR"
                break
            raw_jobs = response.json().get("jobs") or []
        except Exception as erro:
            logger.warning(f"⚠️ [Himalayas] Erro na página {page_index + 1} (q={query_term or 'feed'}): {erro}")
            status = "TRUNCATED" if collected else "ERROR"
            break

        if not raw_jobs:
            break
        for raw_job in raw_jobs:
            parsed = parse_himalayas_job(raw_job, title_terms, seniority_filter)
            if parsed is not None:
                collected.append(parsed)
        if len(raw_jobs) < HIMALAYAS_PAGE_SIZE:
            break
    return collected, status


@ProviderRegistry.register
class HimalayasProvider(JobProviderStrategy):
    """Provedor para vagas remotas estruturadas via API JSON pública do Himalayas."""

    provider_name: ClassVar[str] = "Himalayas"
    badge_colors: ClassVar[tuple[str, str]] = ("#4f46e5", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        logger.info("🏔️ [Himalayas] Consultando API pública do Himalayas...")
        title_terms = extract_title_terms(context.profile)
        search_terms = _build_himalayas_search_terms(context)
        max_pages = max(1, context.settings.max_paginas_boards)
        timeout = max(context.settings.http_timeout, 10)
        collected: list[JobItem] = []

        if search_terms:
            for term in search_terms:
                batch, status = _fetch_himalayas_pages(
                    url=HIMALAYAS_SEARCH_URL,
                    query_term=term,
                    max_pages=min(2, max_pages),
                    title_terms=title_terms,
                    seniority_filter=context.settings.senioridade_filtro,
                    timeout=timeout,
                )
                collected.extend(batch)
                if context.query_stats is not None:
                    context.query_stats.record("board", term, len(batch), provider="Himalayas", status=status)
        else:
            batch, status = _fetch_himalayas_pages(
                url=HIMALAYAS_API_URL,
                query_term=None,
                max_pages=max_pages,
                title_terms=title_terms,
                seniority_filter=context.settings.senioridade_filtro,
                timeout=timeout,
            )
            collected.extend(batch)
            if context.query_stats is not None:
                context.query_stats.record("board", "recent_feed", len(batch), provider="Himalayas", status=status)

        logger.info(f"🏔️ [Himalayas] {len(collected)} vagas pré-selecionadas coletadas.")
        return collected
