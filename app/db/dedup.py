"""Deterministic URL/canonical key hashing and in-memory job deduplication."""

import hashlib
import urllib.parse
from dataclasses import dataclass

from app.models.job import JobItem


def compute_url_hash(url: str) -> str:
    """Normalize URL by stripping tracking params and regional LinkedIn subdomains, returning a 16-char SHA-256."""
    raw = (url or "").strip()
    if not raw:
        return hashlib.sha256(b"").hexdigest()[:16]

    parsed = urllib.parse.urlsplit(raw)
    netloc = parsed.netloc.lower()
    if netloc.endswith(".linkedin.com"):
        netloc = "www.linkedin.com"
    query_pairs = urllib.parse.parse_qsl(parsed.query, keep_blank_values=False)
    filtered_pairs = [(key, value) for key, value in query_pairs if not key.lower().startswith(("utm_", "trk", "refid", "trackingid"))]
    normalized = urllib.parse.urlunsplit(
        (
            parsed.scheme.lower(),
            netloc,
            parsed.path.rstrip("/"),
            urllib.parse.urlencode(sorted(filtered_pairs)),
            "",
        )
    )
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:16]


def compute_canonical_key(company: str, title: str, work_model: str) -> str:
    """Compute non-unique canonical key for grouping the same role across providers."""
    raw = f"{(company or '').strip().lower()}|{(title or '').strip().lower()}|{(work_model or '').strip().lower()}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


@dataclass(frozen=True)
class KnownEvaluatedJobs:
    """Lightweight key sets of already-evaluated jobs to skip redundant HTTP enrichment."""

    url_hashes: frozenset[str] = frozenset()
    provider_external_ids: frozenset[tuple[str, str]] = frozenset()
    provider_canonical_keys: frozenset[tuple[str, str]] = frozenset()

    def contains(self, item: JobItem) -> bool:
        """Return True if the job matches any known evaluated key."""
        url_hash = compute_url_hash(item.link or item.job_id)
        if url_hash in self.url_hashes:
            return True
        provider_key = (item.provider or "").strip().lower()
        external_id = (item.job_id or "").strip()
        if provider_key and external_id and (provider_key, external_id) in self.provider_external_ids:
            return True
        canonical_key = compute_canonical_key(item.empresa, item.titulo, item.modelo_trabalho.value)
        return bool(provider_key and (provider_key, canonical_key) in self.provider_canonical_keys)


def deduplicate_job_items(items: list[JobItem]) -> list[JobItem]:
    """Deduplicate scraped items in memory by url_hash, (provider, external_id), and (provider, canonical_key)."""
    unique_items: list[JobItem] = []
    seen_urls: set[str] = set()
    seen_prov_ext: set[tuple[str, str]] = set()
    seen_prov_canon: set[tuple[str, str]] = set()

    for item in items:
        url_key = compute_url_hash(item.link or item.job_id)
        prov_key = (item.provider or "").strip().lower()
        ext_id = (item.job_id or "").strip()
        ext_key = (prov_key, ext_id)
        canon_key = (prov_key, compute_canonical_key(item.empresa, item.titulo, item.modelo_trabalho.value))

        if url_key in seen_urls or (prov_key and ext_id and ext_key in seen_prov_ext) or (prov_key and canon_key in seen_prov_canon):
            continue

        seen_urls.add(url_key)
        if prov_key and ext_id:
            seen_prov_ext.add(ext_key)
        if prov_key:
            seen_prov_canon.add(canon_key)
        unique_items.append(item)
    return unique_items
