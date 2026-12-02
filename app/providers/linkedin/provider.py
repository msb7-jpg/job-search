from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import ClassVar

from tqdm import tqdm

from app.core.logging import logger
from app.models.job import JobItem
from app.providers.base import JobProviderStrategy, ProviderContext
from app.providers.linkedin.fetcher import buscar_vagas_linkedin_guest, enriquecer_vaga_linkedin
from app.providers.registry import ProviderRegistry


@ProviderRegistry.register
class LinkedInProvider(JobProviderStrategy):
    provider_name: ClassVar[str] = "LinkedIn"
    badge_colors: ClassVar[tuple[str, str]] = ("#0a66c2", "#ffffff")
    supports_enrichment: ClassVar[bool] = True

    def enrichment_workers(self, context: ProviderContext) -> int:
        return context.settings.max_workers_jobs

    def search_jobs(self, context: ProviderContext) -> list[JobItem]:
        queries_vistas: set[str] = set()
        queries: list[str] = []
        for query in context.profile.queries_jobs:
            query_limpa = query.strip()
            if query_limpa and query_limpa.lower() not in queries_vistas:
                queries_vistas.add(query_limpa.lower())
                queries.append(query_limpa)

        if not queries:
            return []

        locations = [loc.strip() for loc in context.settings.localizacoes_linkedin if loc.strip()]
        if not locations:
            locations = [context.settings.localizacao_linkedin]
        search_pairs = [(keyword, location) for location in locations for keyword in queries]
        workers = min(8, max(2, len(search_pairs)))
        vagas_coletadas: list[JobItem] = []

        logger.info(f"💼 [LINKEDIN] Buscando {len(queries)} queries de tecnologia em {', '.join(locations)}...")
        with (
            ThreadPoolExecutor(max_workers=workers) as executor,
            tqdm(total=len(search_pairs), desc="💼 [LINKEDIN] Queries", unit="query") as barra,
        ):
            futuros = {}
            for keyword, location in search_pairs:
                status_holder: list[str] = []
                futuro = executor.submit(
                    buscar_vagas_linkedin_guest,
                    keywords=keyword,
                    location=location,
                    filtro_tempo=context.settings.filtro_tempo,
                    apenas_remoto=context.settings.apenas_remoto,
                    senioridade_filtro=context.settings.senioridade_filtro,
                    usar_proxy=context.settings.usar_proxy,
                    timeout=context.settings.http_timeout,
                    max_retries=context.settings.http_max_retries,
                    max_paginas=context.settings.max_paginas_jobs,
                    status_out=status_holder,
                )
                futuros[futuro] = (keyword, location, status_holder)

            for futuro in as_completed(futuros):
                keyword, location, status_holder = futuros[futuro]
                try:
                    resultados = futuro.result()
                    vagas_coletadas.extend(resultados)
                    status_label = status_holder[0] if status_holder else "OK"
                    if context.query_stats is not None:
                        context.query_stats.record(
                            "jobs",
                            keyword,
                            len(resultados),
                            provider="LinkedIn",
                            location=location,
                            status=status_label,
                        )
                except Exception as erro:
                    logger.warning(f"⚠️ [LINKEDIN] Erro na query '{keyword}' em '{location}': {erro}")
                    if context.query_stats is not None:
                        context.query_stats.record(
                            "jobs",
                            keyword,
                            0,
                            provider="LinkedIn",
                            location=location,
                            status="ERROR",
                        )
                finally:
                    barra.update(1)

        return vagas_coletadas

    def enrich_job(self, job: JobItem, context: ProviderContext) -> JobItem | None:
        return enriquecer_vaga_linkedin(
            job=job,
            apenas_remoto=context.settings.apenas_remoto,
            senioridade_filtro=context.settings.senioridade_filtro,
            usar_proxy=context.settings.usar_proxy,
            timeout=context.settings.http_timeout,
            max_retries=context.settings.http_max_retries,
        )
