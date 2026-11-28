"""Candidate collection and batch replenishment helpers for RealtimeProxyRotator."""

import asyncio
import logging
import threading
from collections.abc import Callable

from proxy_pool.record import ProxyRecord
from proxy_pool.sources import ProxySourcesCollector, sanitizar_esquema_proxy
from proxy_pool.telemetry import record_source_stat
from proxy_pool.validator import validate_records_batch

logger = logging.getLogger("proxy_pool")


def collect_new_candidates(
    *,
    lock: threading.RLock,
    seen_cache: set[str],
    tested_proxies: set[str],
) -> list[tuple[str, str]]:
    """Collect and deduplicate candidate proxies from all configured sources."""
    raw_candidates = ProxySourcesCollector.coletar_todas_as_fontes_com_origem()
    fresh: list[tuple[str, str]] = []
    with lock:
        for proxy_raw, source_name in raw_candidates:
            sanitized = sanitizar_esquema_proxy(proxy_raw)
            if not sanitized:
                continue
            if sanitized not in seen_cache and sanitized not in tested_proxies:
                seen_cache.add(sanitized)
                tested_proxies.add(sanitized)
                fresh.append((sanitized, source_name))
    logger.info(f"🔍 [PROXY-ROTATOR] Total de novos candidatos inéditos para validação: {len(fresh)}")
    return fresh


def run_replenish_cycle(
    *,
    collect_fn: Callable[[], list[tuple[str, str]]],
    absorb_fn: Callable[[list[tuple[str, str]], list[ProxyRecord]], None],
    max_concurrency: int,
    show_progress: bool = False,
) -> int:
    """Collect candidates, validate them concurrently, and absorb approved records."""
    candidates = collect_fn()
    if not candidates:
        return 0
    approved = asyncio.run(validate_records_batch(candidates, max_concurrency=max_concurrency, timeout=2.5, show_progress=show_progress))
    absorb_fn(candidates, approved)
    return len(approved)


def absorb_approved_records(
    *,
    candidates_with_source: list[tuple[str, str]],
    approved: list[ProxyRecord],
    records: dict[str, ProxyRecord],
    dead_proxies: set[str],
    source_stats: dict[str, dict[str, int]],
) -> None:
    """Update pool records, dead set, and per-source telemetry from a validation batch."""
    approved_urls = {rec.url for rec in approved}
    for _, source_name in candidates_with_source:
        record_source_stat(source_stats, source_name, tested=1)

    for record in approved:
        existing = records.get(record.url)
        if existing:
            existing.record_success(record.latency_ewma)
        else:
            records[record.url] = record
        dead_proxies.discard(record.url)
        record_source_stat(source_stats, record.source, approved=1)

    for proxy_url, _ in candidates_with_source:
        if proxy_url not in approved_urls and proxy_url not in records:
            dead_proxies.add(proxy_url)


def try_warm_start(
    *,
    cached_records: list[ProxyRecord],
    absorb_fn: Callable[[list[tuple[str, str]], list[ProxyRecord]], None],
    max_concurrency: int,
) -> int:
    """Validate cached Tier-A proxies and absorb any healthy ones; returns approved count."""
    if not cached_records:
        return 0
    logger.info(f"⚡ [PROXY-ROTATOR] Testando Warm Start com {len(cached_records)} proxies Tier-A em cache...")
    cache_pairs = [(rec.url, rec.source) for rec in cached_records]
    approved_cache = asyncio.run(
        validate_records_batch(cache_pairs, max_concurrency=min(100, max_concurrency), timeout=2.0, show_progress=False)
    )
    if approved_cache:
        absorb_fn(cache_pairs, approved_cache)
        logger.info(f"🚀 [PROXY-ROTATOR] Warm Start concluído! {len(approved_cache)} proxies Tier-A prontos imediatamente.")
    return len(approved_cache)
