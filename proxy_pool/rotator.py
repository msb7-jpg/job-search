"""Thread-safe reactive proxy rotator with EWMA priority queue and inline circuit breaker."""

import asyncio
import logging
import threading
import time
from collections import deque
from pathlib import Path
from typing import Any

from proxy_pool.cache import load_tier_a_cache, save_tier_a_cache
from proxy_pool.pool_ops import apply_failure_feedback, apply_success_feedback, select_next_proxy, sync_valid_deque
from proxy_pool.record import ProxyRecord
from proxy_pool.replenish import absorb_approved_records, collect_new_candidates, run_replenish_cycle, try_warm_start
from proxy_pool.telemetry import build_telemetry_summary, log_telemetry_summary
from proxy_pool.validator import test_proxy_sync, validate_records_batch

logger = logging.getLogger("proxy_pool")


class RealtimeProxyRotator:
    """Reactive producer-consumer proxy manager with EWMA priority queue and inline circuit breaker."""

    MIN_READY_THRESHOLD: int = 12
    CONNECT_TIMEOUT: float = 2.0
    READ_TIMEOUT: float = 2.8
    NODE_TTL_SECONDS: float = 600.0
    TIER_A_TTL_SECONDS: float = 1800.0

    def __init__(self, tier_a_cache_path: Path | None = None) -> None:
        self._lock = threading.RLock()
        self._replenish_lock = threading.Lock()
        self._is_replenishing = False

        self._records: dict[str, ProxyRecord] = {}
        self.valid_proxies: deque[str] = deque()
        self.dead_proxies: set[str] = set()
        self.tested_proxies: set[str] = set()
        self.seen_cache: set[str] = set()

        self.source_stats: dict[str, dict[str, int]] = {}
        self._total_scraped: int = 0
        self._total_approved: int = 0
        self._last_telemetry_ts: float = 0.0
        self._pool_initialized: bool = False
        self.tier_a_cache_path: Path = tier_a_cache_path or (Path.cwd() / "proxy_tier_a.json")

    @property
    def total_valid(self) -> int:
        with self._lock:
            self._sync_valid_deque_locked()
            return len(self.valid_proxies)

    def _sync_valid_deque_locked(self) -> None:
        self.valid_proxies = sync_valid_deque(self._records, self.dead_proxies, self.NODE_TTL_SECONDS)

    def carregar_cache_tier_a(self) -> list[ProxyRecord]:
        return load_tier_a_cache(
            self.tier_a_cache_path,
            ttl_seconds=self.TIER_A_TTL_SECONDS,
            dead_proxies=self.dead_proxies,
        )

    def salvar_cache_tier_a(self) -> None:
        with self._lock:
            records = list(self._records.values())
        save_tier_a_cache(self.tier_a_cache_path, records)

    def _carregar_novos_candidatos_com_origem(self) -> list[tuple[str, str]]:
        fresh = collect_new_candidates(lock=self._lock, seen_cache=self.seen_cache, tested_proxies=self.tested_proxies)
        with self._lock:
            self._total_scraped += len(fresh)
        return fresh

    @classmethod
    def testar_proxy_sincrono(cls, proxy_str: str, timeout: float = 2.0) -> bool:
        return test_proxy_sync(proxy_str, timeout=timeout)

    def _absorver_registros_aprovados(
        self,
        candidates_with_source: list[tuple[str, str]],
        approved: list[ProxyRecord],
    ) -> None:
        with self._lock:
            absorb_approved_records(
                candidates_with_source=candidates_with_source,
                approved=approved,
                records=self._records,
                dead_proxies=self.dead_proxies,
                source_stats=self.source_stats,
            )
            self._total_approved += len(approved)
            self._sync_valid_deque_locked()

        self.salvar_cache_tier_a()
        self._emitir_telemetria(forcar=True)

    def inicializar_pool(self, max_concurrency: int = 250, strategy: object = None) -> None:
        with self._lock:
            if self._pool_initialized and len(self.valid_proxies) > 0:
                return
            self._pool_initialized = True

        warm_count = try_warm_start(
            cached_records=self.carregar_cache_tier_a(),
            absorb_fn=self._absorver_registros_aprovados,
            max_concurrency=max_concurrency,
        )
        if warm_count >= self.MIN_READY_THRESHOLD:
            self._disparar_reabastecimento_background(max_concurrency=max_concurrency)
            return

        logger.info("🚀 [PROXY-ROTATOR] Inicializando Pool Reativo de Proxies com Pre-Flight TLS...")
        candidates = self._carregar_novos_candidatos_com_origem()
        if not candidates:
            logger.warning("[PROXY-ROTATOR] Nenhum candidato carregado das fontes públicas.")
            return

        approved = asyncio.run(validate_records_batch(candidates, max_concurrency=max_concurrency, timeout=2.5, show_progress=True))
        self._absorver_registros_aprovados(candidates, approved)
        logger.info(f"✅ [PROXY-ROTATOR] {self.total_valid} proxies aprovados e ordenados por EWMA no pool inicial.")

    def _collect_candidates_with_reset(self) -> list[tuple[str, str]]:
        candidates = self._carregar_novos_candidatos_com_origem()
        if candidates:
            return candidates
        with self._lock:
            self.tested_proxies.clear()
            self.seen_cache.clear()
        return self._carregar_novos_candidatos_com_origem()

    def _disparar_reabastecimento_background(self, max_concurrency: int = 250) -> None:
        if not self._replenish_lock.acquire(blocking=False):
            return

        def _worker() -> None:
            try:
                self._is_replenishing = True
                added = run_replenish_cycle(
                    collect_fn=self._collect_candidates_with_reset,
                    absorb_fn=self._absorver_registros_aprovados,
                    max_concurrency=max_concurrency,
                )
                if added:
                    logger.info(f"🔄 [PROXY-ROTATOR] Reabastecimento em background concluído: +{added} nós (Ativos: {self.total_valid}).")
            except Exception as error:
                logger.debug(f"[PROXY-ROTATOR] Erro no reabastecimento em background: {error}")
            finally:
                self._is_replenishing = False
                self._replenish_lock.release()

        threading.Thread(target=_worker, name="ProxyHarvesterReplenish", daemon=True).start()

    def reabastecer_pool_se_vazio(self, max_concurrency: int = 250) -> None:
        current_total = self.total_valid
        if current_total >= self.MIN_READY_THRESHOLD:
            return
        if current_total > 0:
            self._disparar_reabastecimento_background(max_concurrency=max_concurrency)
            return
        if self._is_replenishing:
            for _ in range(15):
                time.sleep(0.2)
                if self.total_valid > 0:
                    return
            return
        if not self._replenish_lock.acquire(blocking=False):
            return

        try:
            self._is_replenishing = True
            logger.warning("⚠️ [PROXY-ROTATOR] Pool de proxies esgotado! Executando reabastecimento de emergência...")
            added = run_replenish_cycle(
                collect_fn=self._collect_candidates_with_reset,
                absorb_fn=self._absorver_registros_aprovados,
                max_concurrency=max_concurrency,
            )
            if not added and self.total_valid == 0:
                logger.error("❌ [PROXY-ROTATOR] Não foi possível encontrar candidatos nas fontes públicas.")
                return
            logger.info(f"✅ [PROXY-ROTATOR] Pool recarregado com {self.total_valid} proxies saudáveis.")
        finally:
            self._is_replenishing = False
            self._replenish_lock.release()

    def get_proxy(self) -> ProxyRecord | None:
        if self.total_valid < self.MIN_READY_THRESHOLD:
            self._disparar_reabastecimento_background()

        with self._lock:
            self._sync_valid_deque_locked()
            return select_next_proxy(self._records, self.valid_proxies, self.dead_proxies)

    def release_proxy(self, proxy_str: str) -> None:
        with self._lock:
            record = self._records.get(proxy_str)
            if record and record.in_flight > 0:
                record.in_flight -= 1

    def report_success(self, proxy_str: str, latency: float) -> None:
        with self._lock:
            apply_success_feedback(
                proxy_str=proxy_str,
                latency=latency,
                records=self._records,
                dead_proxies=self.dead_proxies,
                source_stats=self.source_stats,
            )
            self._sync_valid_deque_locked()

        self._emitir_telemetria(forcar=False)

    def report_failure(
        self,
        proxy_str: str,
        status_code: int | None = None,
        motivo: str = "falha",
        is_critical_timeout: bool = False,
    ) -> None:
        with self._lock:
            apply_failure_feedback(
                proxy_str=proxy_str,
                status_code=status_code,
                motivo=motivo,
                is_critical_timeout=is_critical_timeout,
                records=self._records,
                valid_proxies=self.valid_proxies,
                dead_proxies=self.dead_proxies,
            )
            self._sync_valid_deque_locked()

        if self.total_valid < self.MIN_READY_THRESHOLD:
            self._disparar_reabastecimento_background()

    def adicionar_proxy_valido(self, proxy_str: str, latency: float = 1.0, source: str = "manual") -> None:
        with self._lock:
            record = self._records.get(proxy_str)
            if record is None:
                self._records[proxy_str] = ProxyRecord(url=proxy_str, source=source, latency_ewma=latency, total_successes=1)
            else:
                record.record_success(latency)
            self.dead_proxies.discard(proxy_str)
            self._sync_valid_deque_locked()

    def obter_proximo_proxy(self) -> dict[str, str] | None:
        proxy_str = self.obter_proxima_string_proxy()
        return {"http": proxy_str, "https": proxy_str} if proxy_str else None

    def obter_proxima_string_proxy(self) -> str | None:
        with self._lock:
            if self.valid_proxies and not self._records:
                for url in list(self.valid_proxies):
                    if url not in self.dead_proxies:
                        self._records[url] = ProxyRecord(url=url, latency_ewma=1.0)

        if self.total_valid == 0:
            self.reabastecer_pool_se_vazio()

        record = self.get_proxy()
        if record is not None:
            return record.url

        with self._lock:
            if not self.valid_proxies:
                return None
            selected = self.valid_proxies[0]
            self.valid_proxies.rotate(-1)
            return selected

    def obter_resumo_telemetria(self) -> dict[str, Any]:
        with self._lock:
            return build_telemetry_summary(
                records=self._records,
                dead_proxies=self.dead_proxies,
                source_stats=self.source_stats,
                total_scraped=self._total_scraped,
                total_approved=self._total_approved,
            )

    def _emitir_telemetria(self, forcar: bool = False) -> None:
        now = time.time()
        if not forcar and (now - self._last_telemetry_ts) < 30.0:
            return
        self._last_telemetry_ts = now
        log_telemetry_summary(self.obter_resumo_telemetria())


ProxyRotator = RealtimeProxyRotator
rotator = RealtimeProxyRotator()
