"""Pre-flight async and sync proxy validation."""

import asyncio
import contextlib
import time

import httpx
import requests
from tqdm import tqdm

from proxy_pool.record import ProxyRecord
from proxy_pool.sources import DEFAULT_HEADERS, validar_integridade_semantica_resposta


async def test_proxy_async(
    proxy_str: str,
    semaphore: asyncio.Semaphore,
    pbar: tqdm | None = None,
    timeout: float = 2.5,
    source: str = "public",
) -> ProxyRecord | None:
    """Test TLS/CONNECT handshake and semantic integrity against a fast canary."""
    async with semaphore:
        started_at = time.perf_counter()
        with contextlib.suppress(httpx.RequestError, httpx.TimeoutException, ValueError, Exception):
            proxy_url = httpx.URL(proxy_str)
            granular_timeout = httpx.Timeout(
                connect=min(2.0, timeout),
                read=timeout,
                write=2.0,
                pool=2.0,
            )
            limits = httpx.Limits(max_connections=20, max_keepalive_connections=5)
            async with httpx.AsyncClient(
                proxy=proxy_url,
                follow_redirects=True,
                verify=False,  # noqa: S501
                timeout=granular_timeout,
                limits=limits,
            ) as client:
                response = await client.get(
                    "https://api.ipify.org?format=json",
                    headers={"User-Agent": DEFAULT_HEADERS["User-Agent"]},
                )
                latency = time.perf_counter() - started_at
                if response.status_code == 200 and latency <= (timeout + 0.5):
                    body = str(response.text or "")
                    if validar_integridade_semantica_resposta(body, expected_marker="ip"):
                        return ProxyRecord(
                            url=proxy_str,
                            source=source,
                            latency_ewma=round(latency, 4),
                            total_successes=1,
                        )
        if pbar is not None:
            pbar.update(1)
        return None


def test_proxy_sync(proxy_str: str, timeout: float = 2.0) -> bool:
    """Synchronous proxy validation with semantic response check."""
    try:
        response = requests.get(
            "https://httpbin.org/ip",
            proxies={"http": proxy_str, "https": proxy_str},
            headers=DEFAULT_HEADERS,
            timeout=timeout,
        )
        if response.status_code == 200 and validar_integridade_semantica_resposta(response.text):
            return True
    except Exception:
        return False
    return False


async def validate_records_batch(
    candidates_with_source: list[tuple[str, str]],
    max_concurrency: int,
    timeout: float = 2.5,
    show_progress: bool = True,
) -> list[ProxyRecord]:
    """Validate candidate proxies concurrently and return approved ProxyRecords sorted by priority."""
    if not candidates_with_source:
        return []

    semaphore = asyncio.Semaphore(max_concurrency)
    if show_progress:
        with tqdm(total=len(candidates_with_source), desc="🔍 Validando Proxies (Pre-Flight TLS)", unit="nó") as pbar:
            tasks = [
                test_proxy_async(proxy_str, semaphore, pbar, timeout=timeout, source=source) for proxy_str, source in candidates_with_source
            ]
            results = await asyncio.gather(*tasks)
    else:
        tasks = [
            test_proxy_async(proxy_str, semaphore, None, timeout=timeout, source=source) for proxy_str, source in candidates_with_source
        ]
        results = await asyncio.gather(*tasks)

    approved = [record for record in results if record is not None]
    approved.sort(key=lambda rec: rec.priority)
    return approved
