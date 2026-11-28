"""Locked pool-state operations (EWMA deque sync and circuit-breaker feedback)."""

import logging
import time
from collections import deque

from proxy_pool.record import ProxyRecord

logger = logging.getLogger("proxy_pool")


def sync_valid_deque(
    records: dict[str, ProxyRecord],
    dead_proxies: set[str],
    node_ttl_seconds: float,
) -> deque[str]:
    """Rebuild priority-sorted valid proxy deque and purge expired/dead records."""
    active_sorted: list[ProxyRecord] = []
    expired: list[str] = []

    for proxy_url, record in list(records.items()):
        if not record.is_active or proxy_url in dead_proxies:
            expired.append(proxy_url)
            continue
        if record.is_expired(node_ttl_seconds) and record.in_flight == 0:
            expired.append(proxy_url)
            continue
        record.calculate_priority()
        active_sorted.append(record)

    for proxy_url in expired:
        records.pop(proxy_url, None)

    active_sorted.sort(key=lambda item: (item.in_flight > 0, item.priority))
    return deque(record.url for record in active_sorted)


def apply_success_feedback(
    *,
    proxy_str: str,
    latency: float,
    records: dict[str, ProxyRecord],
    dead_proxies: set[str],
    source_stats: dict[str, dict[str, int]],
) -> None:
    """Apply positive EWMA feedback and increment source success counter."""
    record = records.get(proxy_str)
    if record is None:
        record = ProxyRecord(url=proxy_str, latency_ewma=max(0.05, latency), total_successes=1)
        records[proxy_str] = record
    else:
        if record.in_flight > 0:
            record.in_flight -= 1
        record.record_success(latency)

    stats = source_stats.setdefault(record.source, {"testados": 1, "aprovados": 1, "sucessos_reais": 0})
    stats["sucessos_reais"] += 1
    dead_proxies.discard(proxy_str)


def apply_failure_feedback(
    *,
    proxy_str: str,
    status_code: int | None,
    motivo: str,
    is_critical_timeout: bool,
    records: dict[str, ProxyRecord],
    valid_proxies: deque[str],
    dead_proxies: set[str],
) -> None:
    """Apply circuit-breaker backoff or purge a failing proxy."""
    record = records.get(proxy_str)
    if record is not None:
        if record.in_flight > 0:
            record.in_flight -= 1
        keep_in_pool = record.record_failure(status_code=status_code, is_critical_timeout=is_critical_timeout)
        if not keep_in_pool:
            records.pop(proxy_str, None)
            dead_proxies.add(proxy_str)
            logger.debug(f"🗑️ [CIRCUIT-BREAKER] Proxy expurgado ({motivo}): {proxy_str} | Ativos: {len(valid_proxies)}")
        return

    if proxy_str in valid_proxies:
        valid_proxies.remove(proxy_str)
    dead_proxies.add(proxy_str)


def select_next_proxy(
    records: dict[str, ProxyRecord],
    valid_proxies: deque[str],
    dead_proxies: set[str],
) -> ProxyRecord | None:
    """Select the lowest-priority active proxy (preferring in_flight == 0) and increment in_flight."""
    active = [rec for rec in records.values() if rec.is_active and rec.url not in dead_proxies]
    if not active:
        return None
    active.sort(key=lambda rec: (rec.in_flight > 0, rec.in_flight, rec.priority))
    chosen = active[0]
    chosen.in_flight += 1
    chosen.last_used = time.time()
    if valid_proxies and valid_proxies[0] == chosen.url:
        valid_proxies.rotate(-1)
    return chosen
