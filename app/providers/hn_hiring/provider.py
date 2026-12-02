import re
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

HN_ALGOLIA_SEARCH_URL = "https://hn.algolia.com/api/v1/search_by_date"
HN_ALGOLIA_ITEM_URL = "https://hn.algolia.com/api/v1/items"
HN_ITEM_WEB_URL = "https://news.ycombinator.com/item?id="


def _extract_hn_header(description_md: str) -> tuple[str, str, str]:
    """Extrai empresa, cargo e localização aproximada da primeira linha de um comentário HN."""
    first_line = next((line.strip() for line in description_md.splitlines() if line.strip()), "")
    parts = [part.strip() for part in re.split(r"\s*\|\s*", first_line) if part.strip()]
    company = parts[0][:80] if parts else "YC / HN Startup"
    title = parts[1][:120] if len(parts) >= 2 else first_line[:120] or "Software Engineer (HN)"
    location = parts[2][:80] if len(parts) >= 3 else "Remote / See description"
    return company, title, location


def parse_hn_job_hit(hit: dict, title_terms: list[str], apenas_remoto: bool) -> JobItem | None:
    """Converte um post `tags=job` da API Algolia em JobItem."""
    object_id = str(hit.get("objectID") or "").strip()
    title = str(hit.get("title") or "").strip()
    if not object_id or not title:
        return None
    if not matches_title_terms(title, title_terms):
        return None

    description_md = clean_html_description(str(hit.get("story_text") or ""))
    combined_lower = f"{title} {description_md}".lower()
    is_remote = "remote" in combined_lower
    if apenas_remoto and not is_remote:
        return None

    link = str(hit.get("url") or f"{HN_ITEM_WEB_URL}{object_id}").strip()
    return JobItem(
        job_id=build_deterministic_job_id("hn_job", object_id, link),
        provider="HN Hiring",
        titulo=title,
        empresa=str(hit.get("author") or "HN Job").strip(),
        localizacao="Remote" if is_remote else "See posting",
        data_postagem=parse_iso_or_utc_date(str(hit.get("created_at") or "")),
        modelo_trabalho=WorkModelEnum.REMOTO if is_remote else WorkModelEnum.NAO_ESPECIFICADO,
        link=link,
        descricao_resumida=(description_md or title)[:300],
        descricao_completa=description_md or title,
    )


def parse_hn_whoishiring_comment(comment: dict, title_terms: list[str], apenas_remoto: bool) -> JobItem | None:
    """Converte um comentário da thread mensal 'Who is Hiring?' em JobItem."""
    raw_text = str(comment.get("text") or "").strip()
    comment_id = str(comment.get("id") or "").strip()
    if not raw_text or not comment_id:
        return None

    description_md = clean_html_description(raw_text)
    if not description_md:
        return None

    company, title, location = _extract_hn_header(description_md)
    if not matches_title_terms(title, title_terms, extra_text=description_md[:400]):
        return None

    text_lower = description_md.lower()
    is_remote = "remote" in text_lower
    if apenas_remoto and not is_remote:
        return None

    link = f"{HN_ITEM_WEB_URL}{comment_id}"
    return JobItem(
        job_id=build_deterministic_job_id("hn_comment", comment_id, link),
        provider="HN Hiring",
        titulo=title,
        empresa=company,
        localizacao=location,
        data_postagem=parse_iso_or_utc_date(str(comment.get("created_at") or "")),
        modelo_trabalho=WorkModelEnum.REMOTO if is_remote else WorkModelEnum.NAO_ESPECIFICADO,
        link=link,
        descricao_resumida=description_md[:300],
        descricao_completa=description_md,
    )


@ProviderRegistry.register
class HnHiringProvider(JobProviderStrategy):
    """Provedor para vagas diretas via HN Algolia (tags=job + thread mensal Who is Hiring)."""

    provider_name: ClassVar[str] = "HN Hiring"
    badge_colors: ClassVar[tuple[str, str]] = ("#ea580c", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def _fetch_algolia_jobs(self, title_terms: list[str], apenas_remoto: bool, timeout: int) -> list[JobItem]:
        collected: list[JobItem] = []
        try:
            response = requests.get(
                HN_ALGOLIA_SEARCH_URL,
                params={"tags": "job", "hitsPerPage": 50},
                headers=DEFAULT_HTTP_HEADERS,
                timeout=timeout,
            )
            if response.status_code != 200:
                return []
            for hit in response.json().get("hits") or []:
                parsed = parse_hn_job_hit(hit, title_terms, apenas_remoto)
                if parsed is not None:
                    collected.append(parsed)
        except Exception as erro:
            logger.warning(f"⚠️ [HN Hiring] Erro ao consultar tags=job: {erro}")
        return collected

    def _fetch_latest_whoishiring(self, title_terms: list[str], apenas_remoto: bool, timeout: int) -> list[JobItem]:
        try:
            search_resp = requests.get(
                HN_ALGOLIA_SEARCH_URL,
                params={"query": "Ask HN: Who is hiring", "tags": "ask_hn", "hitsPerPage": 3},
                headers=DEFAULT_HTTP_HEADERS,
                timeout=timeout,
            )
            if search_resp.status_code != 200:
                return []
            hits = search_resp.json().get("hits") or []
            story = next((hit for hit in hits if "who is hiring" in str(hit.get("title") or "").lower()), None)
            if story is None:
                return []

            story_id = str(story.get("objectID") or "").strip()
            item_resp = requests.get(f"{HN_ALGOLIA_ITEM_URL}/{story_id}", headers=DEFAULT_HTTP_HEADERS, timeout=timeout)
            if item_resp.status_code != 200:
                return []

            collected: list[JobItem] = []
            for comment in item_resp.json().get("children") or []:
                parsed = parse_hn_whoishiring_comment(comment, title_terms, apenas_remoto)
                if parsed is not None:
                    collected.append(parsed)
        except Exception as erro:
            logger.warning(f"⚠️ [HN Hiring] Erro ao consultar thread mensal: {erro}")
            return []
        else:
            return collected

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        logger.info("🟧 [HN Hiring] Consultando HN Algolia e thread 'Who is Hiring?'...")
        title_terms = extract_title_terms(context.profile)
        timeout = max(context.settings.http_timeout, 10)
        jobs_feed = self._fetch_algolia_jobs(title_terms, context.settings.apenas_remoto, timeout)
        thread_jobs = self._fetch_latest_whoishiring(title_terms, context.settings.apenas_remoto, timeout)
        if context.query_stats is not None:
            context.query_stats.record("board", "hn_algolia_jobs", len(jobs_feed), provider="HN Hiring")
            context.query_stats.record("board", "who_is_hiring_thread", len(thread_jobs), provider="HN Hiring")
        total = jobs_feed + thread_jobs
        logger.info(f"🟧 [HN Hiring] {len(total)} vagas coletadas ({len(jobs_feed)} job posts, {len(thread_jobs)} comentários).")
        return total
