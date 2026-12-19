import re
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

GETONBOARD_API_URL = "https://www.getonbrd.com/api/v0/categories/programming/jobs"
GETONBOARD_PER_PAGE = 50
SPANISH_LATAM_TITLE_TERMS = (
    "desarrollador",
    "desarrolladora",
    "programador",
    "programadora",
    "ingeniero de software",
    "ingeniera de software",
)


def _merge_title_terms(base_terms: list[str]) -> list[str]:
    seen: set[str] = set()
    merged: list[str] = []
    for raw_term in (*base_terms, *SPANISH_LATAM_TITLE_TERMS):
        clean = raw_term.strip().lower()
        if clean and clean not in seen:
            seen.add(clean)
            merged.append(clean)
    return merged


def _map_getonboard_work_model(attrs: dict) -> WorkModelEnum:
    modality = str(attrs.get("remote_modality") or "").strip().lower()
    if attrs.get("remote") is True or modality in ("fully_remote", "remote_local", "remote"):
        return WorkModelEnum.REMOTO
    if "hybrid" in modality:
        return WorkModelEnum.HIBRIDO
    if modality == "no_remote" or attrs.get("remote") is False:
        return WorkModelEnum.PRESENCIAL
    return WorkModelEnum.NAO_ESPECIFICADO


def _map_getonboard_seniority(raw_seniority: object) -> SeniorityEnum:
    if isinstance(raw_seniority, dict):
        raw_seniority = raw_seniority.get("data", {}).get("id") or raw_seniority.get("name") or ""
    text = str(raw_seniority or "").strip().lower()
    if text in ("1", "2") or any(token in text for token in ("junior", "entry", "trainee", "intern")) or re.search(r"\b(?:1|2)\b", text):
        return SeniorityEnum.JUNIOR
    if text == "3" or any(token in text for token in ("semi", "mid", "pleno")) or re.search(r"\b3\b", text):
        return SeniorityEnum.PLENO
    if text in ("4", "5") or any(token in text for token in ("senior", "lead", "expert")) or re.search(r"\b(?:4|5)\b", text):
        return SeniorityEnum.SENIOR
    return SeniorityEnum.NAO_ESPECIFICADO


def _extract_company_name(attrs: dict) -> str:
    company = attrs.get("company")
    if isinstance(company, dict):
        nested = company.get("data", {})
        if isinstance(nested, dict):
            return str(nested.get("attributes", {}).get("name") or nested.get("name") or "N/A").strip() or "N/A"
        return str(company.get("name") or "N/A").strip() or "N/A"
    return str(company or "N/A").strip() or "N/A"


def parse_getonboard_job(item: dict, title_terms: list[str], apenas_remoto: bool, seniority_filter: str) -> JobItem | None:
    """Converte um recurso JSON:API do Get on Board em JobItem normalizado."""
    raw_attrs = item.get("attributes")
    attrs = raw_attrs if isinstance(raw_attrs, dict) else {}
    if not attrs:
        return None

    title = str(attrs.get("title") or "").strip()
    raw_links = item.get("links")
    links = raw_links if isinstance(raw_links, dict) else {}
    link = str(links.get("public_url") or attrs.get("url") or "").strip()
    if not title or not link:
        return None
    if not matches_title_terms(title, title_terms):
        return None

    work_model = _map_getonboard_work_model(attrs)
    if apenas_remoto and work_model != WorkModelEnum.REMOTO:
        return None

    seniority = _map_getonboard_seniority(attrs.get("seniority"))
    if seniority_filter == "JUNIOR" and seniority in (SeniorityEnum.PLENO, SeniorityEnum.SENIOR):
        return None

    countries = attrs.get("countries") or []
    country_str = ", ".join(str(country) for country in countries[:4]) if isinstance(countries, list) and countries else ""
    location = str(attrs.get("country") or country_str or ("Remote LATAM" if work_model == WorkModelEnum.REMOTO else "LATAM")).strip()

    body_parts = [str(attrs.get(key) or "") for key in ("description", "functions", "benefits") if attrs.get(key)]
    description_md = clean_html_description("\n".join(body_parts))
    salary_line = format_salary_range(attrs.get("min_salary"), attrs.get("max_salary"), currency="USD", period="month")
    full_description = f"{description_md}\n\n{salary_line}".strip() if salary_line else description_md

    return JobItem(
        job_id=build_deterministic_job_id("getonboard", str(item.get("id") or ""), link),
        provider="Get on Board",
        titulo=title,
        empresa=_extract_company_name(attrs),
        localizacao=location,
        data_postagem=parse_ms_timestamp(attrs.get("published_at")),
        senioridade=seniority,
        modelo_trabalho=work_model,
        link=link,
        descricao_resumida=(description_md or title)[:300],
        descricao_completa=full_description,
    )


@ProviderRegistry.register
class GetOnBoardProvider(JobProviderStrategy):
    """Provedor para vagas tech na América Latina e remotas via JSON:API do Get on Board."""

    provider_name: ClassVar[str] = "Get on Board"
    badge_colors: ClassVar[tuple[str, str]] = ("#0d9488", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        logger.info("🌎 [Get on Board] Consultando feed JSON:API do Get on Board...")
        title_terms = _merge_title_terms(extract_title_terms(context.profile))
        max_pages = max(1, context.settings.max_paginas_boards)
        timeout = max(context.settings.http_timeout, 10)
        collected: list[JobItem] = []

        for page in range(1, max_pages + 1):
            try:
                response = requests.get(
                    GETONBOARD_API_URL,
                    params={"per_page": GETONBOARD_PER_PAGE, "page": page, "expand": '["company"]'},
                    headers=DEFAULT_HTTP_HEADERS,
                    timeout=timeout,
                )
                if response.status_code != 200:
                    logger.warning(f"⚠️ [Get on Board] Status {response.status_code} na página {page}")
                    break
                payload = response.json()
            except Exception as erro:
                logger.warning(f"⚠️ [Get on Board] Erro na página {page}: {erro}")
                break

            entries = payload.get("data") or []
            if not entries:
                break

            for entry in entries:
                parsed = parse_getonboard_job(
                    entry,
                    title_terms=title_terms,
                    apenas_remoto=context.settings.apenas_remoto,
                    seniority_filter=context.settings.senioridade_filtro,
                )
                if parsed is not None:
                    collected.append(parsed)

            if len(entries) < GETONBOARD_PER_PAGE:
                break

        if context.query_stats is not None:
            context.query_stats.record("board", "category:programming", len(collected), provider="Get on Board")
        logger.info(f"🌎 [Get on Board] {len(collected)} vagas pré-selecionadas coletadas.")
        return collected
