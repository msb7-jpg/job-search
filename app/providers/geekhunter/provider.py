import json
import re
from typing import ClassVar
from urllib.parse import urlparse

import requests

from app.core.logging import logger
from app.models.enums import SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.providers.ats_common import (
    DEFAULT_HTTP_HEADERS,
    build_deterministic_job_id,
    clean_html_description,
    parse_iso_or_utc_date,
)
from app.providers.base import JobProviderStrategy, ProviderContext
from app.providers.registry import ProviderRegistry
from app.shared.classifiers import classificar_modelo_trabalho, classificar_senioridade

GEEKHUNTER_SEARCH_URL = "https://www.geekhunter.com/pt/vagas"
GEEKHUNTER_HEADERS: dict[str, str] = {
    **DEFAULT_HTTP_HEADERS,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
}
_JSON_LD_RE = re.compile(r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', re.DOTALL | re.IGNORECASE)


def _extract_json_ld_objects(html_text: str) -> list[dict]:
    objects: list[dict] = []
    for raw_block in _JSON_LD_RE.findall(html_text or ""):
        try:
            parsed = json.loads(raw_block.strip())
        except json.JSONDecodeError:
            continue
        if isinstance(parsed, dict):
            objects.append(parsed)
        elif isinstance(parsed, list):
            objects.extend(entry for entry in parsed if isinstance(entry, dict))
    return objects


def _company_hint_from_url(job_url: str) -> str:
    parts = [segment for segment in urlparse(job_url).path.split("/") if segment]
    if len(parts) >= 3 and parts[2] == "jobs":
        slug = re.sub(r"-\d+$", "", parts[1]).replace("-", " ").strip()
        if slug:
            return slug.title()
    return "N/A"


def parse_geekhunter_search_html(html_text: str) -> list[JobItem]:
    """Extrai itens da lista Schema.org `ItemList` embutida na busca pública do GeekHunter."""
    collected: list[JobItem] = []
    seen_urls: set[str] = set()
    for block in _extract_json_ld_objects(html_text):
        if block.get("@type") != "ItemList":
            continue
        elements = block.get("itemListElement") or []
        if not isinstance(elements, list):
            continue
        for element in elements:
            if not isinstance(element, dict):
                continue
            title = str(element.get("name") or "").strip()
            link = str(element.get("url") or "").strip()
            if not title or not link or link in seen_urls:
                continue
            seen_urls.add(link)
            collected.append(
                JobItem(
                    job_id=build_deterministic_job_id("geekhunter", "", link),
                    provider="GeekHunter",
                    titulo=title,
                    empresa=_company_hint_from_url(link),
                    localizacao="Brasil",
                    data_postagem="Recente",
                    modelo_trabalho=WorkModelEnum.NAO_ESPECIFICADO,
                    link=link,
                    descricao_resumida=title[:300],
                    descricao_completa="",
                )
            )
    return collected


def _map_experience_months(experience_req: object) -> SeniorityEnum | None:
    if not isinstance(experience_req, dict):
        return None
    raw_months = experience_req.get("monthsOfExperience")
    months: float | None = None
    if isinstance(raw_months, (int, float)):
        months = float(raw_months)
    elif isinstance(raw_months, str) and raw_months.strip().isdigit():
        months = float(raw_months.strip())
    if months is None or months <= 0:
        return None
    if months >= 60:
        return SeniorityEnum.SENIOR
    if months >= 36:
        return SeniorityEnum.PLENO
    return SeniorityEnum.JUNIOR


def _format_skills_line(raw_skills: object) -> str:
    if isinstance(raw_skills, list):
        items = [str(skill).strip() for skill in raw_skills if str(skill).strip()]
        return f"Skills: {', '.join(items)}" if items else ""
    text = str(raw_skills or "").strip()
    return f"Skills: {text}" if text else ""


def _resolve_posting_location(posting: dict, work_model: WorkModelEnum) -> str:
    if work_model == WorkModelEnum.REMOTO:
        reqs = posting.get("applicantLocationRequirements")
        if isinstance(reqs, list) and reqs:
            names = [str(entry.get("name") or "").strip() for entry in reqs if isinstance(entry, dict) and entry.get("name")]
            if names:
                joined = ", ".join(names[:3])
                return "Remoto (Brasil)" if joined.upper() in ("BRA", "BR", "BRAZIL", "BRASIL") else f"Remoto ({joined})"
        return "Remoto (Brasil)"
    job_location = posting.get("jobLocation")
    if isinstance(job_location, dict):
        address = job_location.get("address")
        if isinstance(address, dict):
            parts = [str(address.get(key) or "").strip() for key in ("addressLocality", "addressRegion", "addressCountry")]
            loc_text = ", ".join(part for part in parts if part)
            if loc_text:
                return loc_text
    return "Brasil"


def _resolve_seniority(text_seniority: SeniorityEnum, months_seniority: SeniorityEnum | None) -> SeniorityEnum:
    if SeniorityEnum.SENIOR in (text_seniority, months_seniority):
        return SeniorityEnum.SENIOR
    if SeniorityEnum.PLENO in (text_seniority, months_seniority):
        return SeniorityEnum.PLENO
    if months_seniority is not None:
        return months_seniority
    return text_seniority


def apply_geekhunter_job_posting(
    job: JobItem,
    html_text: str,
    apenas_remoto: bool,
    senioridade_filtro: str,
) -> JobItem | None:
    """Enriquece um JobItem com o JSON-LD Schema.org `JobPosting` da página da vaga no GeekHunter."""
    posting = next((block for block in _extract_json_ld_objects(html_text) if block.get("@type") == "JobPosting"), None)
    if posting is None:
        return job

    raw_title = str(posting.get("title") or "").strip()
    if raw_title:
        job.titulo = raw_title

    org = posting.get("hiringOrganization")
    if isinstance(org, dict) and str(org.get("name") or "").strip():
        job.empresa = str(org["name"]).strip()

    raw_date = str(posting.get("datePosted") or "").strip()
    if raw_date:
        job.data_postagem = parse_iso_or_utc_date(raw_date)

    description_md = clean_html_description(str(posting.get("description") or ""))
    skills_line = _format_skills_line(posting.get("skills"))
    full_description = f"{description_md}\n\n{skills_line}".strip() if skills_line else (description_md or job.titulo)
    job.descricao_completa = full_description
    job.descricao_resumida = (description_md or job.titulo)[:300]

    location_type = str(posting.get("jobLocationType") or "").strip().upper()
    if location_type == "TELECOMMUTE":
        job.modelo_trabalho = WorkModelEnum.REMOTO
    else:
        job.modelo_trabalho = classificar_modelo_trabalho(job.titulo, job.localizacao, full_description, padrao_remoto=False)

    job.localizacao = _resolve_posting_location(posting, job.modelo_trabalho)
    text_seniority = classificar_senioridade(job.titulo, full_description, padrao_junior=(senioridade_filtro == "JUNIOR"))
    months_seniority = _map_experience_months(posting.get("experienceRequirements"))
    job.senioridade = _resolve_seniority(text_seniority, months_seniority)
    return job


def _build_search_terms(context: ProviderContext) -> list[str]:
    raw_terms = list(context.profile.queries_ats) or [context.profile.primary_skill]
    seen: set[str] = set()
    terms: list[str] = []
    for raw_term in raw_terms:
        clean = (raw_term or "").strip()
        lowered = clean.lower()
        if clean and lowered not in seen:
            seen.add(lowered)
            terms.append(clean)
    return terms


@ProviderRegistry.register
class GeekHunterProvider(JobProviderStrategy):
    """Provedor brasileiro baseado em JSON-LD Schema.org (`ItemList` + `JobPosting`) do GeekHunter."""

    provider_name: ClassVar[str] = "GeekHunter"
    badge_colors: ClassVar[tuple[str, str]] = ("#7c3aed", "#ffffff")
    supports_enrichment: ClassVar[bool] = True

    def enrichment_workers(self, context: ProviderContext) -> int:
        return min(8, max(1, context.settings.max_workers_ats))

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        search_terms = _build_search_terms(context)
        timeout = max(context.settings.http_timeout, 10)
        logger.info(f"🟪 [GeekHunter] Consultando {len(search_terms)} termo(s) no GeekHunter...")
        collected: list[JobItem] = []
        seen_links: set[str] = set()

        for term in search_terms:
            status = "OK"
            term_jobs: list[JobItem] = []
            try:
                response = requests.get(
                    GEEKHUNTER_SEARCH_URL,
                    params={"searchTerm": term},
                    headers=GEEKHUNTER_HEADERS,
                    timeout=timeout,
                )
                if response.status_code != 200:
                    logger.warning(f"⚠️ [GeekHunter] Status {response.status_code} para termo '{term}'.")
                    status = "ERROR"
                else:
                    term_jobs = parse_geekhunter_search_html(response.text)
            except Exception as erro:
                logger.warning(f"⚠️ [GeekHunter] Erro ao buscar termo '{term}': {erro}")
                status = "ERROR"

            if context.query_stats is not None:
                context.query_stats.record("ats", term, len(term_jobs), provider="GeekHunter", status=status)

            for job in term_jobs:
                if job.link not in seen_links:
                    seen_links.add(job.link)
                    collected.append(job)

        logger.info(f"🟪 [GeekHunter] {len(collected)} vagas únicas coletadas.")
        return collected

    def enrich_job(self, job: JobItem, context: ProviderContext) -> JobItem | None:
        timeout = max(context.settings.http_timeout, 10)
        try:
            response = requests.get(job.link, headers=GEEKHUNTER_HEADERS, timeout=timeout)
            if response.status_code != 200:
                logger.debug(f"⚠️ [GeekHunter] Status {response.status_code} ao enriquecer '{job.link}'.")
                return job
            return apply_geekhunter_job_posting(
                job,
                response.text,
                apenas_remoto=context.settings.apenas_remoto,
                senioridade_filtro=context.settings.senioridade_filtro,
            )
        except Exception as erro:
            logger.debug(f"⚠️ [GeekHunter] Falha ao enriquecer '{job.link}': {erro}")
            return job
