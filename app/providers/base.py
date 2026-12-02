from abc import ABC, abstractmethod
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from threading import Lock
from typing import ClassVar

from tqdm import tqdm

from app.core.config import Settings
from app.core.logging import logger
from app.db import KnownEvaluatedJobs, deduplicate_job_items
from app.models.job import JobItem
from app.profiles.base import Profile
from app.shared.classifiers import avaliar_titulo_flexivel_ti


class QueryStatsCollector:
    """Thread-safe accumulator for per-query job counts during a scrape run."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._counts: dict[tuple[str, str, str, str], tuple[int, str]] = {}

    def record(
        self,
        target: str,
        query_text: str,
        jobs_found: int,
        *,
        provider: str = "",
        location: str = "",
        status: str = "OK",
    ) -> None:
        """Add `jobs_found` to the count for `(target, provider, query_text, location)`."""
        clean = query_text.strip()
        if not clean:
            return
        clean_provider = provider.strip()
        clean_location = location.strip()
        clean_status = (status or "OK").strip().upper()
        with self._lock:
            key = (target, clean_provider, clean, clean_location)
            prev_count, prev_status = self._counts.get(key, (0, "OK"))
            next_status = clean_status if clean_status != "OK" else prev_status
            self._counts[key] = (prev_count + max(0, jobs_found), next_status)

    def snapshot(self) -> dict[tuple[str, str, str, str], tuple[int, str]]:
        """Return a shallow copy of accumulated `(target, provider, query_text, location) -> (count, status)` metrics."""
        with self._lock:
            return dict(self._counts)


@dataclass(frozen=True)
class ProviderContext:
    settings: Settings
    profile: Profile
    known_evaluated: KnownEvaluatedJobs | None = None
    query_stats: QueryStatsCollector | None = None


def record_title_term_stats(
    context: ProviderContext,
    terms: list[str],
    jobs: list[JobItem],
    *,
    provider: str = "",
) -> None:
    """Record how many fetched jobs matched each configured title filter term."""
    if context.query_stats is None or not terms:
        return
    seen: set[str] = set()
    for raw_term in terms:
        clean = raw_term.strip()
        lowered = clean.lower()
        if not clean or lowered in seen:
            continue
        seen.add(lowered)
        matched = sum(1 for job in jobs if lowered in job.titulo.lower())
        context.query_stats.record("inhire", clean, matched, provider=provider)


class JobProviderStrategy(ABC):
    """Contrato padrão (Strategy + Template Method) para provedores de vagas."""

    provider_name: ClassVar[str] = "Generic"
    badge_colors: ClassVar[tuple[str, str]] = ("#475569", "#ffffff")
    supports_enrichment: ClassVar[bool] = False

    def is_enabled(self, settings: Settings) -> bool:
        desabilitados = {nome.strip().lower() for nome in settings.provedores_desabilitados}
        return self.provider_name.lower() not in desabilitados

    def enrichment_workers(self, context: ProviderContext) -> int:
        return min(10, context.settings.max_workers_ats)

    @abstractmethod
    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        """Fase 1: Busca rápida / listagem de vagas brutas no provedor."""

    def enrich_job(self, job: JobItem, context: ProviderContext) -> JobItem | None:
        """Fase 2 (Opcional): Enriquece detalhes completos de uma vaga candidata.

        Retornar None descarta a vaga (ex: recência expirada detectada no detalhe).
        """
        return job

    def _deduplicate_batch(self, vagas_brutas: list[JobItem]) -> list[JobItem]:
        """Remove duplicatas locais por url_hash, external_id e canonical_key dentro do mesmo provedor."""
        for vaga in vagas_brutas:
            vaga.provider = self.provider_name
        return deduplicate_job_items(vagas_brutas)

    def _enrich_candidates(self, candidatas: list[JobItem], context: ProviderContext) -> list[JobItem]:
        workers = max(1, min(self.enrichment_workers(context), len(candidatas)))
        vagas_enriquecidas: list[JobItem] = []

        with (
            ThreadPoolExecutor(max_workers=workers) as executor,
            tqdm(total=len(candidatas), desc=f"⚡ [{self.provider_name}] Enriquecendo", unit="vaga") as barra,
        ):
            futuros = [executor.submit(self.enrich_job, vaga, context) for vaga in candidatas]
            for futuro in as_completed(futuros):
                try:
                    resultado = futuro.result()
                    if resultado is not None:
                        resultado.provider = self.provider_name
                        vagas_enriquecidas.append(resultado)
                except Exception as erro:
                    logger.debug(f"⚠️ [{self.provider_name}] Erro ao enriquecer vaga: {erro}")
                finally:
                    barra.update(1)
        return vagas_enriquecidas

    def fetch_jobs(self, context: ProviderContext) -> list[JobItem]:
        """Ciclo formal padronizado: busca -> deduplicação -> filtro flexível de título -> enriquecimento concorrente."""
        vagas_brutas = self.search_jobs(context)
        if not vagas_brutas:
            return []

        unicas = self._deduplicate_batch(vagas_brutas)

        candidatas: list[JobItem] = []
        descartadas_titulo: list[JobItem] = []
        for vaga in unicas:
            aprovado_titulo, motivo_titulo = avaliar_titulo_flexivel_ti(vaga.titulo)
            if aprovado_titulo:
                candidatas.append(vaga)
            else:
                vaga.camada_descarte = "Camada 0 - Filtro Flexível de Título"
                vaga.motivo_descarte = motivo_titulo
                descartadas_titulo.append(vaga)

        if not candidatas:
            logger.info(
                f"🔌 [{self.provider_name}] {len(unicas)} vagas coletadas -> 0 elegíveis após filtro flexível de título "
                f"({len(descartadas_titulo)} descartadas)."
            )
            return descartadas_titulo

        if not (self.supports_enrichment and context.settings.enriquecer_detalhes):
            logger.info(
                f"🔌 [{self.provider_name}] {len(candidatas)} vagas elegíveis (sem enriquecimento extra; "
                f"{len(descartadas_titulo)} descartadas por título)."
            )
            return candidatas + descartadas_titulo

        known_evaluated = context.known_evaluated
        para_enriquecer: list[JobItem] = []
        ja_avaliadas_puladas: list[JobItem] = []
        for vaga in candidatas:
            if known_evaluated is not None and known_evaluated.contains(vaga):
                ja_avaliadas_puladas.append(vaga)
            else:
                para_enriquecer.append(vaga)

        vagas_enriquecidas = self._enrich_candidates(para_enriquecer, context) if para_enriquecer else []

        if ja_avaliadas_puladas:
            logger.info(
                f"🔌 [{self.provider_name}] {len(vagas_enriquecidas)} novas enriquecidas | "
                f"{len(ja_avaliadas_puladas)} já avaliadas no banco (enriquecimento pulado) | "
                f"{len(descartadas_titulo)} descartadas por título."
            )
        else:
            logger.info(
                f"🔌 [{self.provider_name}] {len(vagas_enriquecidas)} vagas enriquecidas "
                f"({len(descartadas_titulo)} descartadas por título)."
            )
        return vagas_enriquecidas + ja_avaliadas_puladas + descartadas_titulo
