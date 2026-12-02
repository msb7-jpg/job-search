import time
from pathlib import Path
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
    parse_iso_or_utc_date,
)
from app.providers.base import JobProviderStrategy, ProviderContext
from app.providers.registry import ProviderRegistry

REMOTIVE_API_URL = "https://remotive.com/api/remote-jobs"


def _can_call_remotive(cache_file: Path, cooldown_hours: int) -> bool:
    if cooldown_hours <= 0 or not cache_file.exists():
        return True
    try:
        last_ts = float(cache_file.read_text(encoding="utf-8").strip())
    except (OSError, ValueError):
        return True
    return (time.time() - last_ts) >= (cooldown_hours * 3600)


def _record_remotive_call(cache_file: Path) -> None:
    try:
        cache_file.parent.mkdir(parents=True, exist_ok=True)
        cache_file.write_text(str(time.time()), encoding="utf-8")
    except OSError:
        return


def parse_remotive_job(item: dict, title_terms: list[str]) -> JobItem | None:
    """Converte um registro JSON da API pública do Remotive em JobItem."""
    title = str(item.get("title") or "").strip()
    link = str(item.get("url") or "").strip()
    if not title or not link:
        return None

    tags = [str(tag) for tag in (item.get("tags") or []) if tag]
    if not matches_title_terms(title, title_terms, extra_text=" ".join(tags)):
        return None

    company = str(item.get("company_name") or "N/A").strip() or "N/A"
    location = str(item.get("candidate_required_location") or "Remote").strip() or "Remote"
    description_md = clean_html_description(str(item.get("description") or ""))
    salary = str(item.get("salary") or "").strip()
    full_description = f"{description_md}\n\nSalary: {salary}".strip() if salary else description_md

    return JobItem(
        job_id=build_deterministic_job_id("remotive", str(item.get("id") or ""), link),
        provider="Remotive",
        titulo=title,
        empresa=company,
        localizacao=location,
        data_postagem=parse_iso_or_utc_date(str(item.get("publication_date") or "")),
        modelo_trabalho=WorkModelEnum.REMOTO,
        link=link,
        descricao_resumida=(description_md or title)[:300],
        descricao_completa=full_description or title,
    )


@ProviderRegistry.register
class RemotiveProvider(JobProviderStrategy):
    """Provedor para Remotive (desabilitado por padrão devido ao limite de 4 req/dia)."""

    provider_name: ClassVar[str] = "Remotive"
    badge_colors: ClassVar[tuple[str, str]] = ("#047857", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        cache_file = context.settings.data_dir / "remotive_last_fetch.txt"
        if not _can_call_remotive(cache_file, context.settings.remotive_cooldown_hours):
            logger.info("⏳ [Remotive] Cooldown ativo (máx. 4 req/dia); consulta ignorada.")
            return []

        logger.info("🟢 [Remotive] Consultando feed público do Remotive...")
        title_terms = extract_title_terms(context.profile)
        timeout = max(context.settings.http_timeout, 10)

        try:
            response = requests.get(
                REMOTIVE_API_URL,
                params={"category": "software-dev"},
                headers=DEFAULT_HTTP_HEADERS,
                timeout=timeout,
            )
            if response.status_code != 200:
                logger.warning(f"⚠️ [Remotive] Status {response.status_code} ao consultar API.")
                return []
            _record_remotive_call(cache_file)
            payload = response.json()
        except Exception as erro:
            logger.warning(f"⚠️ [Remotive] Erro na requisição: {erro}")
            return []

        collected: list[JobItem] = []
        for raw_job in payload.get("jobs") or []:
            parsed = parse_remotive_job(raw_job, title_terms)
            if parsed is not None:
                collected.append(parsed)

        logger.info(f"🟢 [Remotive] {len(collected)} vagas pré-selecionadas coletadas.")
        return collected
