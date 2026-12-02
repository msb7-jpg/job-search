import html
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

WWR_RSS_URL = "https://weworkremotely.com/categories/remote-programming-jobs.rss"
_ITEM_RE = re.compile(r"<item>(.*?)</item>", re.DOTALL | re.IGNORECASE)


def _extract_rss_tag(item_xml: str, tag_name: str) -> str:
    match = re.search(rf"<{tag_name}(?:\s[^>]*)?>(.*?)</{tag_name}>", item_xml, re.DOTALL | re.IGNORECASE)
    if not match:
        return ""
    value = match.group(1).strip()
    if value.startswith("<![CDATA[") and value.endswith("]]>"):
        value = value[9:-3]
    return html.unescape(value).strip()


def _split_wwr_title(raw_title: str) -> tuple[str, str]:
    if ":" in raw_title:
        company, role = raw_title.split(":", 1)
        return company.strip() or "N/A", role.strip() or raw_title
    return "N/A", raw_title.strip()


def parse_wwr_rss(rss_text: str, title_terms: list[str]) -> list[JobItem]:
    """Extrai itens do feed RSS do We Work Remotely preservando links e Markdown limpo."""
    collected: list[JobItem] = []
    for item_xml in _ITEM_RE.findall(rss_text or ""):
        raw_title = _extract_rss_tag(item_xml, "title")
        link = _extract_rss_tag(item_xml, "link") or _extract_rss_tag(item_xml, "guid")
        if not raw_title or not link:
            continue

        company, role_title = _split_wwr_title(raw_title)
        if not matches_title_terms(role_title, title_terms, extra_text=company):
            continue

        region = _extract_rss_tag(item_xml, "region") or "Remote Worldwide"
        raw_desc = _extract_rss_tag(item_xml, "description")
        description_md = clean_html_description(raw_desc)
        pub_date = parse_iso_or_utc_date(_extract_rss_tag(item_xml, "pubDate"))

        collected.append(
            JobItem(
                job_id=build_deterministic_job_id("wwr", _extract_rss_tag(item_xml, "guid"), link),
                provider="WWR",
                titulo=role_title,
                empresa=company,
                localizacao=region,
                data_postagem=pub_date,
                modelo_trabalho=WorkModelEnum.REMOTO,
                link=link,
                descricao_resumida=(description_md or role_title)[:300],
                descricao_completa=description_md or role_title,
            )
        )
    return collected


@ProviderRegistry.register
class WeWorkRemotelyProvider(JobProviderStrategy):
    """Provedor para feed RSS público de programação do We Work Remotely."""

    provider_name: ClassVar[str] = "WWR"
    badge_colors: ClassVar[tuple[str, str]] = ("#b91c1c", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        logger.info("📡 [WWR] Consultando feed RSS do We Work Remotely...")
        title_terms = extract_title_terms(context.profile)
        timeout = max(context.settings.http_timeout, 10)
        headers = {**DEFAULT_HTTP_HEADERS, "Accept": "application/rss+xml,application/xml,text/xml;q=0.9"}

        try:
            response = requests.get(WWR_RSS_URL, headers=headers, timeout=timeout)
            if response.status_code != 200:
                logger.warning(f"⚠️ [WWR] Status {response.status_code} ao consultar RSS.")
                return []
            collected = parse_wwr_rss(response.text, title_terms)
        except Exception as erro:
            logger.warning(f"⚠️ [WWR] Erro ao consultar feed RSS: {erro}")
            return []
        else:
            if context.query_stats is not None:
                context.query_stats.record("board", "remote_programming_rss", len(collected), provider="WWR")
            logger.info(f"📡 [WWR] {len(collected)} vagas pré-selecionadas coletadas.")
            return collected
