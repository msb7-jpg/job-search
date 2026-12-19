import os
import re
from typing import ClassVar

import requests

from app.core.logging import logger
from app.models.enums import SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.providers.ats_common import (
    DEFAULT_HTTP_HEADERS,
    build_deterministic_job_id,
    extract_title_terms,
    matches_title_terms,
    parse_iso_or_utc_date,
)
from app.providers.base import JobProviderStrategy, ProviderContext
from app.providers.registry import ProviderRegistry

GITHUB_VAGAS_REPOS: tuple[str, ...] = (
    "backend-br/vagas",
    "frontendbr/vagas",
    "react-brasil/vagas",
)
GITHUB_ISSUES_API_TEMPLATE = "https://api.github.com/repos/{repo}/issues"
GITHUB_ISSUES_PER_PAGE = 30

_COMPANY_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"@\s*([^\|\[\]\(\)\n]+?)(?:\s*$|\s*[\|\[\]\(\)])"),
    re.compile(r"\bn[ao]\s+([A-ZÀ-ÿ0-9][A-Za-zÀ-ÿ0-9&._\- ]{1,40}?)(?:\s*$|\s*[\|\[\]\(\)\-])"),
)


def _build_github_headers() -> dict[str, str]:
    headers = {
        **DEFAULT_HTTP_HEADERS,
        "Accept": "application/vnd.github+json",
    }
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _extract_label_names(item: dict) -> list[str]:
    raw_labels = item.get("labels") or []
    names: list[str] = []
    for label in raw_labels:
        if isinstance(label, dict):
            name = str(label.get("name") or "").strip()
            if name:
                names.append(name)
        elif isinstance(label, str) and label.strip():
            names.append(label.strip())
    return names


def _map_github_work_model(title: str, labels: list[str]) -> WorkModelEnum:
    combined = f"{title} {' '.join(labels)}".lower()
    if any(token in combined for token in ("remoto", "remote", "home office")):
        return WorkModelEnum.REMOTO
    if any(token in combined for token in ("híbrido", "hibrido", "hybrid")):
        return WorkModelEnum.HIBRIDO
    if any(token in combined for token in ("presencial", "alocado")):
        return WorkModelEnum.PRESENCIAL
    return WorkModelEnum.NAO_ESPECIFICADO


def _map_github_seniority(title: str, labels: list[str]) -> SeniorityEnum:
    combined = f"{title} {' '.join(labels)}".lower()
    if any(token in combined for token in ("estágio", "estagio", "intern", "trainee")):
        return SeniorityEnum.ESTAGIO
    if any(token in combined for token in ("júnior", "junior", "jr")):
        return SeniorityEnum.JUNIOR
    if any(token in combined for token in ("pleno", "mid")):
        return SeniorityEnum.PLENO
    if any(token in combined for token in ("sênior", "senior", "especialista", "tech lead", "staff")):
        return SeniorityEnum.SENIOR
    return SeniorityEnum.NAO_ESPECIFICADO


def _extract_company_from_title(title: str) -> str:
    for pattern in _COMPANY_PATTERNS:
        match = pattern.search(title)
        if not match:
            continue
        candidate = match.group(1).strip(" -|[]().,;:/")
        if candidate:
            return candidate
    return "GitHub Vagas"


def parse_github_vaga_issue(
    item: dict,
    repo: str,
    title_terms: list[str],
    apenas_remoto: bool,
    seniority_filter: str,
) -> JobItem | None:
    """Converte uma issue de repositório brasileiro de vagas no GitHub em JobItem."""
    if not isinstance(item, dict) or "pull_request" in item:
        return None

    title = str(item.get("title") or "").strip()
    html_url = str(item.get("html_url") or "").strip()
    issue_number = item.get("number")
    if not title or not html_url or issue_number is None:
        return None

    labels = _extract_label_names(item)
    if not matches_title_terms(title, title_terms, extra_text=" ".join(labels)):
        return None

    work_model = _map_github_work_model(title, labels)
    if apenas_remoto and work_model != WorkModelEnum.REMOTO:
        return None

    seniority = _map_github_seniority(title, labels)
    if seniority_filter == "JUNIOR" and seniority in (SeniorityEnum.PLENO, SeniorityEnum.SENIOR):
        return None

    body = str(item.get("body") or "").strip()
    company = _extract_company_from_title(title)
    location = "Remoto" if work_model == WorkModelEnum.REMOTO else "Brasil"
    description = body or title

    return JobItem(
        job_id=build_deterministic_job_id("github_vagas", f"{repo}_{issue_number}", html_url),
        provider="GitHub Vagas",
        titulo=title,
        empresa=company,
        localizacao=location,
        data_postagem=parse_iso_or_utc_date(str(item.get("created_at") or "")),
        senioridade=seniority,
        modelo_trabalho=work_model,
        link=html_url,
        descricao_resumida=description[:300],
        descricao_completa=description,
    )


def _fetch_repo_issues(
    repo: str,
    title_terms: list[str],
    apenas_remoto: bool,
    seniority_filter: str,
    headers: dict[str, str],
    timeout: int,
) -> tuple[list[JobItem], str]:
    url = GITHUB_ISSUES_API_TEMPLATE.format(repo=repo)
    params: dict[str, str | int] = {
        "state": "open",
        "per_page": GITHUB_ISSUES_PER_PAGE,
        "sort": "created",
        "direction": "desc",
    }
    try:
        response = requests.get(url, params=params, headers=headers, timeout=timeout)
        if response.status_code != 200:
            logger.warning(f"⚠️ [GitHub Vagas] Status {response.status_code} ao consultar {repo}.")
            return [], "ERROR"
        payload = response.json()
    except Exception as erro:
        logger.warning(f"⚠️ [GitHub Vagas] Erro ao consultar {repo}: {erro}")
        return [], "ERROR"

    if not isinstance(payload, list):
        return [], "ERROR"

    collected: list[JobItem] = []
    for raw_item in payload:
        parsed = parse_github_vaga_issue(
            raw_item,
            repo=repo,
            title_terms=title_terms,
            apenas_remoto=apenas_remoto,
            seniority_filter=seniority_filter,
        )
        if parsed is not None:
            collected.append(parsed)
    return collected, "OK"


@ProviderRegistry.register
class GitHubVagasProvider(JobProviderStrategy):
    """Provedor para repositórios brasileiros de vagas via GitHub Issues REST API."""

    provider_name: ClassVar[str] = "GitHub Vagas"
    badge_colors: ClassVar[tuple[str, str]] = ("#24292f", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        logger.info(f"🐙 [GitHub Vagas] Consultando {len(GITHUB_VAGAS_REPOS)} repositórios de vagas...")
        title_terms = extract_title_terms(context.profile)
        headers = _build_github_headers()
        timeout = max(context.settings.http_timeout, 10)
        collected: list[JobItem] = []

        for repo in GITHUB_VAGAS_REPOS:
            repo_jobs, status = _fetch_repo_issues(
                repo=repo,
                title_terms=title_terms,
                apenas_remoto=context.settings.apenas_remoto,
                seniority_filter=context.settings.senioridade_filtro,
                headers=headers,
                timeout=timeout,
            )
            collected.extend(repo_jobs)
            if context.query_stats is not None:
                context.query_stats.record("board", repo, len(repo_jobs), provider="GitHub Vagas", status=status)

        logger.info(f"🐙 [GitHub Vagas] {len(collected)} vagas pré-selecionadas coletadas.")
        return collected
