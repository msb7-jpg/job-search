from typing import ClassVar

import requests

from app.core.logging import logger
from app.models.job import JobItem
from app.providers.ats_common import DEFAULT_HTTP_HEADERS, AtsTenant, extract_title_terms
from app.providers.base import JobProviderStrategy, ProviderContext, record_title_term_stats
from app.providers.lever.provider import LEVER_US_URL, parse_lever_job
from app.providers.registry import ProviderRegistry

CIANDT_LEVER_SLUG = "ciandt"
CIANDT_LEVER_URL = LEVER_US_URL.format(slug=CIANDT_LEVER_SLUG)


def parse_ciandt_lever_jobs(
    raw_items: list[dict],
    title_terms: list[str],
    apenas_remoto: bool,
) -> list[JobItem]:
    """Converte postings JSON da CI&T no Lever em JobItems normalizados para o provedor CI&T."""
    tenant = AtsTenant(slug=CIANDT_LEVER_SLUG, name="CI&T")
    vagas: list[JobItem] = []
    for raw_job in raw_items:
        if not isinstance(raw_job, dict):
            continue
        parsed = parse_lever_job(raw_job, tenant, title_terms, apenas_remoto)
        if parsed is None:
            continue
        parsed.provider = "CI&T"
        raw_id = str(raw_job.get("id") or "").strip()
        if raw_id:
            parsed.job_id = f"ciandt_{raw_id}"
        vagas.append(parsed)
    return vagas


@ProviderRegistry.register
class CiandtProvider(JobProviderStrategy):
    """Provedor para vagas da CI&T via API JSON pública do Lever (`ciandt`)."""

    provider_name: ClassVar[str] = "CI&T"
    badge_colors: ClassVar[tuple[str, str]] = ("#e11d48", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        logger.info("🔴 [CI&T] Consultando portal de carreiras da CI&T (Lever API)...")
        title_terms = extract_title_terms(context.profile)
        timeout = max(context.settings.http_timeout, 10)

        try:
            resposta = requests.get(
                CIANDT_LEVER_URL,
                params={"mode": "json"},
                headers=DEFAULT_HTTP_HEADERS,
                timeout=timeout,
            )
            if resposta.status_code != 200:
                logger.warning(f"⚠️ [CI&T] Falha ao consultar Lever da CI&T: Status {resposta.status_code}")
                if context.query_stats is not None:
                    context.query_stats.record("board", "lever:ciandt", 0, provider="CI&T", status="ERROR")
                return []

            raw_items = resposta.json()
            if not isinstance(raw_items, list):
                return []

            vagas = parse_ciandt_lever_jobs(raw_items, title_terms, context.settings.apenas_remoto)
            logger.info(f"🔴 [CI&T] {len(vagas)} vagas pré-selecionadas extraídas.")
            record_title_term_stats(context, context.profile.termos_cargo_inhire, vagas, provider="CI&T")
            if context.query_stats is not None:
                context.query_stats.record("board", "lever:ciandt", len(vagas), provider="CI&T")
        except Exception as erro:
            logger.warning(f"⚠️ [CI&T] Erro ao buscar vagas na CI&T: {erro}")
            if context.query_stats is not None:
                context.query_stats.record("board", "lever:ciandt", 0, provider="CI&T", status="ERROR")
            return []
        else:
            return vagas
