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
    format_salary_range,
    matches_title_terms,
    parse_iso_or_utc_date,
)
from app.providers.base import JobProviderStrategy, ProviderContext
from app.providers.registry import ProviderRegistry

REMOTEOK_API_URL = "https://remoteok.com/api"


def parse_remoteok_item(item: object, title_terms: list[str]) -> JobItem | None:
    """Converte um item do feed RemoteOK ignorando o aviso legal (índice 0) e salários zerados."""
    if not isinstance(item, dict) or "legal" in item:
        return None

    title = str(item.get("position") or "").strip()
    link = str(item.get("apply_url") or item.get("url") or "").strip()
    if not title or not link:
        return None

    tags = [str(tag) for tag in (item.get("tags") or []) if tag]
    if not matches_title_terms(title, title_terms, extra_text=" ".join(tags)):
        return None

    company = str(item.get("company") or "N/A").strip() or "N/A"
    location = str(item.get("location") or "Remote Worldwide").strip() or "Remote Worldwide"
    description_md = clean_html_description(str(item.get("description") or ""))
    salary_line = format_salary_range(item.get("salary_min"), item.get("salary_max"), currency="USD", period="year")
    backlink = str(item.get("url") or link).strip()
    footer_lines = [line for line in [salary_line, f"Source: RemoteOK ({backlink})"] if line]
    full_description = f"{description_md}\n\n" + "\n".join(footer_lines) if description_md else "\n".join(footer_lines)

    return JobItem(
        job_id=build_deterministic_job_id("remoteok", str(item.get("id") or ""), link),
        provider="RemoteOK",
        titulo=title,
        empresa=company,
        localizacao=location,
        data_postagem=parse_iso_or_utc_date(str(item.get("date") or "")),
        modelo_trabalho=WorkModelEnum.REMOTO,
        link=link,
        descricao_resumida=(description_md or title)[:300],
        descricao_completa=full_description,
    )


@ProviderRegistry.register
class RemoteOkProvider(JobProviderStrategy):
    """Provedor para vagas remotas via API pública do RemoteOK."""

    provider_name: ClassVar[str] = "RemoteOK"
    badge_colors: ClassVar[tuple[str, str]] = ("#dc2626", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        logger.info("🔴 [RemoteOK] Consultando feed público do RemoteOK...")
        title_terms = extract_title_terms(context.profile)
        timeout = max(context.settings.http_timeout, 10)

        try:
            response = requests.get(REMOTEOK_API_URL, headers=DEFAULT_HTTP_HEADERS, timeout=timeout)
            if response.status_code != 200:
                logger.warning(f"⚠️ [RemoteOK] Status {response.status_code} ao consultar API.")
                return []
            payload = response.json()
        except Exception as erro:
            logger.warning(f"⚠️ [RemoteOK] Erro na requisição: {erro}")
            return []

        if not isinstance(payload, list) or len(payload) <= 1:
            return []

        collected: list[JobItem] = []
        # Índice 0 da API RemoteOK é sempre o objeto de aviso legal ("legal")
        for raw_item in payload[1:]:
            parsed = parse_remoteok_item(raw_item, title_terms)
            if parsed is not None:
                collected.append(parsed)

        if context.query_stats is not None:
            context.query_stats.record("board", "remoteok_feed", len(collected), provider="RemoteOK")
        logger.info(f"🔴 [RemoteOK] {len(collected)} vagas pré-selecionadas coletadas.")
        return collected
