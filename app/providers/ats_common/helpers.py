import hashlib
import html
import json
import re
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import UTC, datetime
from pathlib import Path
from typing import Protocol

from pydantic import BaseModel

from app.core.logging import logger
from app.models.job import JobItem
from app.profiles.base import Profile
from app.shared.html_formatter import html_to_markdown

DEFAULT_HTTP_HEADERS: dict[str, str] = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "application/json",
}


class AtsTenant(BaseModel):
    """Configuração mínima de um board ATS público (slug + nome legível)."""

    slug: str
    name: str = ""

    @property
    def display_name(self) -> str:
        return (self.name or self.slug).strip()


def load_ats_tenants(tenants_file: Path, ats_key: str) -> list[AtsTenant]:
    """Carrega a lista de tenants para um sistema ATS específico a partir do JSON compartilhado."""
    if not tenants_file.exists():
        return []
    try:
        raw = json.loads(tenants_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as erro:
        logger.warning(f"⚠️ [ATS] Falha ao ler {tenants_file}: {erro}")
        return []

    entries = raw.get(ats_key, []) if isinstance(raw, dict) else []
    tenants: list[AtsTenant] = []
    seen: set[str] = set()
    for entry in entries:
        tenant = _parse_tenant_entry(entry)
        if tenant is None or tenant.slug.lower() in seen:
            continue
        seen.add(tenant.slug.lower())
        tenants.append(tenant)
    return tenants


def _parse_tenant_entry(entry: object) -> AtsTenant | None:
    if isinstance(entry, str):
        slug = entry.strip()
        return AtsTenant(slug=slug, name=slug) if slug else None
    if isinstance(entry, dict):
        slug = str(entry.get("slug") or "").strip()
        name = str(entry.get("name") or entry.get("tenantName") or slug).strip()
        return AtsTenant(slug=slug, name=name) if slug else None
    return None


def extract_title_terms(profile: Profile) -> list[str]:
    """Extrai termos de filtro de cargo deduplicados a partir do perfil ativo."""
    seen: set[str] = set()
    terms: list[str] = []
    for raw_term in profile.termos_cargo_inhire:
        clean = raw_term.strip().lower()
        if clean and clean not in seen:
            seen.add(clean)
            terms.append(clean)
    return terms


def matches_title_terms(title: str, terms: list[str], extra_text: str = "") -> bool:
    """Retorna True se `terms` estiver vazio ou qualquer termo aparecer com limite de palavra no título/contexto."""
    if not terms:
        return True
    combined = f"{title} {extra_text}".lower()
    for term in terms:
        clean = term.strip().lower()
        if not clean:
            continue
        if re.search(rf"(?<!\w){re.escape(clean)}(?!\w)", combined):
            return True
    return False


def build_deterministic_job_id(prefix: str, raw_id: str, fallback_url: str) -> str:
    """Gera job_id determinístico usando sha256 quando raw_id está ausente."""
    clean_id = (raw_id or "").strip()
    if clean_id:
        return f"{prefix}_{clean_id}"
    url_hash = hashlib.sha256(fallback_url.encode("utf-8")).hexdigest()[:16]
    return f"{prefix}_{url_hash}"


def clean_html_description(raw_html: str, unescape_twice: bool = False) -> str:
    """Decodifica HTML (incluindo HTML duplamente escapado do Greenhouse) e converte para Markdown."""
    if not raw_html:
        return ""
    decoded = html.unescape(raw_html)
    if unescape_twice:
        decoded = html.unescape(decoded)
    return html_to_markdown(decoded)


def parse_ms_timestamp(ms_value: int | float | str | None) -> str:
    """Converte timestamp em milissegundos (ex: Lever createdAt) para data YYYY-MM-DD."""
    if ms_value is None:
        return "Recente"
    try:
        numeric = float(ms_value)
        if numeric <= 0:
            return "Recente"
        seconds = numeric / 1000.0 if numeric > 1e11 else numeric
        return datetime.fromtimestamp(seconds, tz=UTC).strftime("%Y-%m-%d")
    except (TypeError, ValueError, OSError):
        return "Recente"


def parse_iso_or_utc_date(raw_date: str | None) -> str:
    """Normaliza datas ISO-8601 ou formatos 'YYYY-MM-DD HH:MM:SS UTC' (ex: Recruitee) para YYYY-MM-DD."""
    clean = (raw_date or "").strip()
    if not clean:
        return "Recente"
    if len(clean) >= 10 and clean[4] == "-" and clean[7] == "-":
        return clean[:10]
    for fmt in ("%Y-%m-%d %H:%M:%S %Z", "%a, %d %b %Y %H:%M:%S %Z", "%a, %d %b %Y %H:%M:%S %z"):
        try:
            return datetime.strptime(clean, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return clean[:10]


def format_salary_range(
    salary_min: int | float | None,
    salary_max: int | float | None,
    currency: str | None = None,
    period: str | None = None,
) -> str:
    """Formata faixa salarial estruturada ignorando valores zerados ou nulos."""
    min_val = int(salary_min) if isinstance(salary_min, (int, float)) and salary_min > 0 else None
    max_val = int(salary_max) if isinstance(salary_max, (int, float)) and salary_max > 0 else None
    if min_val is None and max_val is None:
        return ""
    curr = (currency or "USD").strip().upper()
    if min_val is not None and max_val is not None:
        amount = f"{curr} {min_val:,}-{max_val:,}" if min_val != max_val else f"{curr} {min_val:,}"
    else:
        single = min_val if min_val is not None else max_val
        amount = f"{curr} {single:,}"
    suffix = f"/{period.strip()}" if period and period.strip() else ""
    return f"Compensation: {amount}{suffix}"


class _QueryStatsRecorder(Protocol):
    def record(
        self,
        target: str,
        query_text: str,
        jobs_found: int,
        *,
        provider: str = ...,
        location: str = ...,
        status: str = ...,
    ) -> None: ...


def fetch_ats_tenants_concurrently(
    tenants: list[AtsTenant],
    worker_fn: Callable[[AtsTenant], list[JobItem]],
    max_workers: int,
    provider_label: str,
    query_stats: _QueryStatsRecorder | None = None,
) -> list[JobItem]:
    """Executa busca concorrente em uma lista de tenants ATS com tratamento isolado de falhas."""
    if not tenants:
        logger.info(f"🔌 [{provider_label}] Nenhum tenant configurado em ats_tenants.json.")
        return []

    workers = max(1, min(max_workers, len(tenants)))
    collected: list[JobItem] = []
    with ThreadPoolExecutor(max_workers=workers) as executor:
        futures = {executor.submit(worker_fn, tenant): tenant.slug for tenant in tenants}
        for future in as_completed(futures):
            slug = futures[future]
            try:
                tenant_jobs = future.result()
                collected.extend(tenant_jobs)
                if query_stats is not None:
                    query_stats.record("ats_board", slug, len(tenant_jobs), provider=provider_label)
            except Exception as erro:
                logger.debug(f"⚠️ [{provider_label}] Erro no tenant '{slug}': {erro}")
                if query_stats is not None:
                    query_stats.record("ats_board", slug, 0, provider=provider_label, status="ERROR")
    return collected
