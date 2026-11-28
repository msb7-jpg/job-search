"""Tier-A proxy disk cache persistence."""

import json
import logging
import time
from pathlib import Path

from proxy_pool.record import ProxyRecord

logger = logging.getLogger("proxy_pool")


def load_tier_a_cache(
    cache_path: Path,
    *,
    ttl_seconds: float,
    dead_proxies: set[str],
) -> list[ProxyRecord]:
    """Load Tier-A proxies from disk if within the TTL window."""
    if not cache_path.exists():
        return []
    try:
        payload = json.loads(cache_path.read_text(encoding="utf-8"))
        saved_at = float(payload.get("saved_at", 0.0))
        if (time.time() - saved_at) > ttl_seconds:
            return []

        records: list[ProxyRecord] = []
        for item in payload.get("proxies", []):
            record = ProxyRecord.from_dict(item)
            if record.url and record.url not in dead_proxies:
                records.append(record)
    except Exception as error:
        logger.debug(f"[PROXY-ROTATOR] Failed to read Tier-A cache: {error}")
        return []
    return records


def save_tier_a_cache(cache_path: Path, records: list[ProxyRecord], *, max_nodes: int = 60) -> None:
    """Persist the best active Tier-A nodes to disk for warm starts."""
    try:
        tier_a_nodes = [record.to_dict() for record in sorted(records, key=lambda rec: rec.priority) if record.is_tier_a()][:max_nodes]
        if not tier_a_nodes:
            return

        cache_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "saved_at": time.time(),
            "total": len(tier_a_nodes),
            "proxies": tier_a_nodes,
        }
        cache_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    except Exception as error:
        logger.debug(f"[PROXY-ROTATOR] Could not save Tier-A cache: {error}")
