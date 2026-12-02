from typing import ClassVar

import requests

from app.core.logging import logger
from app.models.enums import WorkModelEnum
from app.models.job import JobItem
from app.providers.ats_common import (
    DEFAULT_HTTP_HEADERS,
    build_deterministic_job_id,
    clean_html_description,
    extract_title_terms,
    matches_title_terms,
    parse_ms_timestamp,
)
from app.providers.base import JobProviderStrategy, ProviderContext
from app.providers.registry import ProviderRegistry

ARBEITNOW_API_URL = "https://www.arbeitnow.com/api/job-board-api"


def parse_arbeitnow_job(item: dict, title_terms: list[str], apenas_remoto: bool) -> JobItem | None:
    """Converte um registro JSON da API do Arbeitnow em JobItem."""
    title = str(item.get("title") or "").strip()
    link = str(item.get("url") or "").strip()
    if not title or not link:
        return None

    tags = [str(tag) for tag in (item.get("tags") or []) if tag]
    if not matches_title_terms(title, title_terms, extra_text=" ".join(tags)):
        return None

    is_remote = bool(item.get("remote"))
    work_model = WorkModelEnum.REMOTO if is_remote else WorkModelEnum.NAO_ESPECIFICADO
    if apenas_remoto and not is_remote:
        return None

    company = str(item.get("company_name") or "N/A").strip() or "N/A"
    location = str(item.get("location") or ("Remote" if is_remote else "Europe")).strip()
    description_md = clean_html_description(str(item.get("description") or ""))

    return JobItem(
        job_id=build_deterministic_job_id("arbeitnow", str(item.get("slug") or ""), link),
        provider="Arbeitnow",
        titulo=title,
        empresa=company,
        localizacao=location,
        data_postagem=parse_ms_timestamp(item.get("created_at")),
        modelo_trabalho=work_model,
        link=link,
        descricao_resumida=(description_md or title)[:300],
        descricao_completa=description_md or title,
    )


@ProviderRegistry.register
class ArbeitnowProvider(JobProviderStrategy):
    """Provedor para vagas do Arbeitnow com resolução opcional de redirect /apply -> ATS real."""

    provider_name: ClassVar[str] = "Arbeitnow"
    badge_colors: ClassVar[tuple[str, str]] = ("#0891b2", "#ffffff")
    supports_enrichment: ClassVar[bool] = True

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        logger.info("🔹 [Arbeitnow] Consultando API pública do Arbeitnow...")
        title_terms = extract_title_terms(context.profile)
        max_pages = max(1, min(context.settings.max_paginas_boards, 2))
        timeout = max(context.settings.http_timeout, 10)
        collected: list[JobItem] = []

        for page in range(1, max_pages + 1):
            try:
                response = requests.get(
                    ARBEITNOW_API_URL,
                    params={"page": page},
                    headers=DEFAULT_HTTP_HEADERS,
                    timeout=timeout,
                )
                if response.status_code != 200:
                    logger.warning(f"⚠️ [Arbeitnow] Status {response.status_code} na página {page}")
                    break
                payload = response.json()
            except Exception as erro:
                logger.warning(f"⚠️ [Arbeitnow] Erro na página {page}: {erro}")
                break

            entries = payload.get("data") or []
            if not entries:
                break
            for entry in entries:
                parsed = parse_arbeitnow_job(entry, title_terms, context.settings.apenas_remoto)
                if parsed is not None:
                    collected.append(parsed)

        if context.query_stats is not None:
            context.query_stats.record("board", "arbeitnow_api", len(collected), provider="Arbeitnow")
        logger.info(f"🔹 [Arbeitnow] {len(collected)} vagas pré-selecionadas coletadas.")
        return collected

    def enrich_job(self, job: JobItem, context: ProviderContext) -> JobItem | None:
        """Resolve o redirecionamento HTTP 302 de `/apply` para revelar a URL direta do ATS."""
        apply_url = f"{job.link.rstrip('/')}/apply"
        timeout = max(context.settings.http_timeout, 8)
        try:
            response = requests.head(apply_url, headers=DEFAULT_HTTP_HEADERS, allow_redirects=False, timeout=timeout)
            redirect_target = str(response.headers.get("Location") or "").strip()
            if redirect_target.startswith("http"):
                job.link = redirect_target
        except Exception as erro:
            logger.debug(f"⚠️ [Arbeitnow] Falha ao resolver redirect de '{job.link}': {erro}")
        return job
