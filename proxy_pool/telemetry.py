"""Operational telemetry helpers for the reactive proxy pool."""

import logging
from typing import Any

from proxy_pool.record import ProxyRecord

logger = logging.getLogger("proxy_pool")


def record_source_stat(
    source_stats: dict[str, dict[str, int]],
    source: str,
    *,
    approved: int = 0,
    tested: int = 0,
) -> None:
    """Increment tested/approved counters for a proxy source."""
    stats = source_stats.setdefault(source, {"testados": 0, "aprovados": 0, "sucessos_reais": 0})
    stats["testados"] += tested
    stats["aprovados"] += approved


def build_telemetry_summary(
    *,
    records: dict[str, ProxyRecord],
    dead_proxies: set[str],
    source_stats: dict[str, dict[str, int]],
    total_scraped: int,
    total_approved: int,
) -> dict[str, Any]:
    """Compute consolidated operational metrics for the proxy pool."""
    active = [rec for rec in records.values() if rec.is_active]
    avg_ewma = sum(rec.latency_ewma for rec in active) / len(active) if active else 0.0
    in_flight = sum(rec.in_flight for rec in active)
    survival_rate = (total_approved / total_scraped * 100.0) if total_scraped > 0 else 0.0
    return {
        "ready_count": len(active),
        "in_flight_count": in_flight,
        "dead_count": len(dead_proxies),
        "survival_rate_pct": round(survival_rate, 2),
        "avg_latency_ewma": round(avg_ewma, 3),
        "sources": dict(source_stats),
    }


def log_telemetry_summary(summary: dict[str, Any]) -> None:
    """Log formatted proxy pool telemetry."""
    logger.info(
        f"📊 [PROXY-TELEMETRY] Ativos={summary['ready_count']} | "
        f"InFlight={summary['in_flight_count']} | "
        f"Sobrevivência={summary['survival_rate_pct']:.1f}% | "
        f"Latência EWMA Média={summary['avg_latency_ewma']:.2f}s"
    )
