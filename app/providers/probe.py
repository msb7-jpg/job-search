import threading
import time
from dataclasses import dataclass
from typing import Literal

from app.core.config import Settings
from app.models.job import JobItem
from app.providers.gupy.fetcher import buscar_vagas_gupy_por_query
from app.providers.inhire.fetcher import buscar_vagas_candidatas_inhire
from app.providers.linkedin.fetcher import buscar_vagas_linkedin_guest

ProbeTarget = Literal["jobs", "ats", "inhire"]

PROBE_COOLDOWN_SECONDS = 10
MAX_PROBE_SAMPLES = 5
LINKEDIN_PAGE_SIZE = 10
GUPY_PAGE_SIZE = 10

_TARGET_PROVIDER_MAP: dict[ProbeTarget, str] = {
    "jobs": "LinkedIn",
    "ats": "Gupy",
    "inhire": "InHire",
}

_cooldown_lock = threading.Lock()
_last_probe_at: dict[str, float] = {}


class ProbeCooldownError(Exception):
    """Raised when a probe target is called again before its cooldown window expires."""

    def __init__(self, retry_after_seconds: int) -> None:
        self.retry_after_seconds = max(1, retry_after_seconds)
        super().__init__(f"Please wait {self.retry_after_seconds}s before probing this target again.")


class ProbeEmptyQueryError(ValueError):
    """Raised when a query probe is invoked with an empty or whitespace-only query."""

    def __init__(self) -> None:
        super().__init__("Query must not be empty.")


class ProbeUpstreamError(Exception):
    """Raised when an upstream provider rate-limits or fails during a dry-run probe."""

    def __init__(self, detail: str, is_rate_limited: bool = False) -> None:
        self.is_rate_limited = is_rate_limited
        super().__init__(f"Upstream provider request failed: {detail or 'unknown error'}")


@dataclass(frozen=True)
class ProbeSample:
    """Lightweight preview item returned from a single-query probe."""

    title: str
    company: str
    location: str
    url: str


@dataclass(frozen=True)
class ProbeResult:
    """Dry-run result for a single search query probe."""

    target: ProbeTarget
    provider: str
    query: str
    count: int
    is_truncated: bool
    latency_ms: int
    cooldown_seconds: int
    samples: list[ProbeSample]


def reset_probe_cooldowns() -> None:
    """Clears in-memory probe cooldown timestamps (intended for tests)."""
    with _cooldown_lock:
        _last_probe_at.clear()


def _acquire_cooldown_slot(target: ProbeTarget) -> None:
    now = time.monotonic()
    with _cooldown_lock:
        previous = _last_probe_at.get(target)
        if previous is not None:
            elapsed = now - previous
            remaining = PROBE_COOLDOWN_SECONDS - elapsed
            if remaining > 0:
                raise ProbeCooldownError(int(remaining) + 1)
        _last_probe_at[target] = now


def _run_target_search(
    target: ProbeTarget,
    clean_query: str,
    settings: Settings,
    use_proxy: bool,
) -> tuple[list[JobItem], bool]:
    if target == "jobs":
        jobs = buscar_vagas_linkedin_guest(
            keywords=clean_query,
            location=settings.localizacao_linkedin,
            filtro_tempo=settings.filtro_tempo,
            apenas_remoto=settings.apenas_remoto,
            senioridade_filtro=settings.senioridade_filtro,
            usar_proxy=use_proxy,
            timeout=settings.http_timeout,
            max_retries=1,
            max_paginas=1,
        )
        return jobs, len(jobs) >= LINKEDIN_PAGE_SIZE

    if target == "ats":
        jobs = buscar_vagas_gupy_por_query(
            termo_busca=clean_query,
            filtro_tempo=settings.filtro_tempo_ats,
            apenas_remoto=settings.apenas_remoto,
            max_paginas=1,
            timeout=settings.http_timeout,
        )
        return jobs, len(jobs) >= GUPY_PAGE_SIZE

    jobs = buscar_vagas_candidatas_inhire(
        caminho_tenants=settings.inhire_tenants_file,
        termos_cargo_inhire=[clean_query.lower()],
        apenas_remoto=settings.apenas_remoto,
        senioridade_filtro=settings.senioridade_filtro,
        max_workers=settings.max_workers_ats,
        timeout=settings.http_timeout,
    )
    return jobs, False


def probe_single_query(
    target: ProbeTarget,
    query: str,
    settings: Settings,
    use_proxy: bool = True,
) -> ProbeResult:
    """Executes a read-only single-query probe without persisting to SQLite or calling the LLM."""
    clean_query = query.strip()
    if not clean_query:
        raise ProbeEmptyQueryError

    _acquire_cooldown_slot(target)
    started = time.monotonic()

    try:
        jobs, is_truncated = _run_target_search(target, clean_query, settings, use_proxy)
    except Exception as exc:
        message = str(exc)
        is_rate_limited = "429" in message or "rate limit" in message.lower()
        raise ProbeUpstreamError(message, is_rate_limited=is_rate_limited) from exc

    latency_ms = max(1, int((time.monotonic() - started) * 1000))
    samples = [
        ProbeSample(
            title=job.titulo,
            company=job.empresa,
            location=job.localizacao,
            url=job.link,
        )
        for job in jobs[:MAX_PROBE_SAMPLES]
    ]

    return ProbeResult(
        target=target,
        provider=_TARGET_PROVIDER_MAP[target],
        query=clean_query,
        count=len(jobs),
        is_truncated=is_truncated,
        latency_ms=latency_ms,
        cooldown_seconds=PROBE_COOLDOWN_SECONDS,
        samples=samples,
    )
