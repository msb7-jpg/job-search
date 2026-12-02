import json
import time
import traceback
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.config import Settings, settings as default_settings
from app.core.logging import log_context, logger, redact_sensitive_text, run_id_var, timed_stage
from app.core.user_config import load_search_config
from app.db import (
    JobRow,
    KnownEvaluatedJobs,
    ScrapeRunRow,
    complete_scrape_run,
    deduplicate_job_items,
    fail_scrape_run,
    get_jobs_for_pdf,
    get_pending_llm_jobs,
    init_db,
    load_evaluated_job_keys,
    save_evaluation,
    save_scrape_query_stats,
    upsert_scraped_jobs,
)
from app.exporters.pdf_exporter import gerar_relatorio_qualificadas_pdf, gerar_relatorio_rejeitadas_pdf
from app.matchers.llm_matcher import filtrar_vagas_com_llm_em_lote
from app.matchers.resume_matcher import aplicar_camada_1
from app.models.job import JobItem
from app.profiles.base import Profile
from app.profiles.predefined import DEFAULT_PROFILE
from app.providers import ProviderContext, ProviderRegistry, QueryStatsCollector
from proxy_pool import rotator


def _inicializar_proxy_pool(settings: Settings) -> None:
    if settings.usar_proxy:
        logger.info("⚙️ Inicializando pool de proxies...")
        rotator.tier_a_cache_path = settings.proxy_tier_a_cache_file
        rotator.inicializar_pool(max_concurrency=settings.max_concurrency_proxies, strategy=settings.estrategia_proxy)
    else:
        logger.info("⚡ Execução em modo direto ativada (sem proxy).")


def _coletar_vagas_concorrente(
    settings: Settings,
    profile: Profile,
    providers_filter: list[str] | None = None,
    known_evaluated: KnownEvaluatedJobs | None = None,
    query_stats: QueryStatsCollector | None = None,
) -> tuple[list[JobItem], list[str], list[str]]:
    """Executa todos os provedores ativos em paralelo e retorna (vagas_unicas, nomes_provedores, erros)."""
    contexto = ProviderContext(
        settings=settings,
        profile=profile,
        known_evaluated=known_evaluated,
        query_stats=query_stats,
    )
    provedores_ativos = ProviderRegistry.get_active_providers(settings)
    if providers_filter:
        filtro_lower = {nome.strip().lower() for nome in providers_filter}
        provedores_ativos = [prov for prov in provedores_ativos if prov.provider_name.lower() in filtro_lower]

    nomes_provedores = [prov.provider_name for prov in provedores_ativos]
    if not provedores_ativos:
        return [], [], []

    logger.info(f"🔌 Executando {len(provedores_ativos)} provedores em paralelo: {', '.join(nomes_provedores)}")
    jobs_brutos: list[JobItem] = []
    erros: list[str] = []

    with ThreadPoolExecutor(max_workers=len(provedores_ativos)) as executor:
        futuros = {executor.submit(prov.fetch_jobs, contexto): prov.provider_name for prov in provedores_ativos}
        for futuro in as_completed(futuros):
            nome_prov = futuros[futuro]
            try:
                vagas_provider = futuro.result()
                for vaga in vagas_provider:
                    vaga.provider = nome_prov
                jobs_brutos.extend(vagas_provider)
            except Exception as erro:
                msg = f"Erro no provedor '{nome_prov}': {erro}"
                logger.warning(f"⚠️ {msg}")
                erros.append(msg)

    jobs_coletados = deduplicate_job_items(jobs_brutos)
    logger.info(f"📦 [PIPELINE] Coleta concluída: {len(jobs_brutos)} brutas -> {len(jobs_coletados)} únicas.")
    return jobs_coletados, nomes_provedores, erros


def _avaliar_e_persistir(
    session: Session,
    pares: list[tuple[JobRow, JobItem]],
    settings: Settings,
    profile: Profile,
    rotulo_lote: str,
    blacklisted_companies: list[str] | None = None,
) -> tuple[int, int, int]:
    """Executa Camada 1 + Camada 2 (LLM) e persiste os resultados no SQLite."""
    aprovados_c1, rejeitados_c1 = aplicar_camada_1(pares, settings, profile, blacklisted_companies=blacklisted_companies)

    for row, item in rejeitados_c1:
        save_evaluation(session, row, item, llm_status="SKIPPED")

    if not aprovados_c1:
        session.commit()
        return 0, len(rejeitados_c1), 0

    item_to_row = {id(item): row for row, item in aprovados_c1}
    candidatos_llm = [item for _, item in aprovados_c1]

    if settings.usar_filtro_llm:
        aprovados_llm, rejeitados_llm, pendentes_llm = filtrar_vagas_com_llm_em_lote(
            vagas=candidatos_llm,
            settings=settings,
            rotulo_lote=rotulo_lote,
        )
        for grupo, status_llm in (
            (aprovados_llm, "APPROVED"),
            (rejeitados_llm, "REJECTED"),
            (pendentes_llm, "PENDING"),
        ):
            for item in grupo:
                save_evaluation(session, item_to_row[id(item)], item, llm_status=status_llm)
        session.commit()
        return len(aprovados_llm), len(rejeitados_c1) + len(rejeitados_llm), len(pendentes_llm)

    for row, item in aprovados_c1:
        save_evaluation(session, row, item, llm_status="APPROVED")
    session.commit()
    return len(aprovados_c1), len(rejeitados_c1), 0


def export_pdfs_from_db(settings: Settings = default_settings) -> None:
    """Gera os PDFs executivos (qualificadas e rejeitadas) a partir do SQLite."""
    engine = init_db(settings.database_path)
    with Session(engine) as session:
        qualificadas, rejeitadas = get_jobs_for_pdf(session)

    gerar_relatorio_qualificadas_pdf(vagas=qualificadas, caminho_pdf=settings.output_pdf_report)
    if rejeitadas:
        gerar_relatorio_rejeitadas_pdf(vagas_rejeitadas=rejeitadas, caminho_pdf=settings.output_rejeitadas_pdf_report)


def rejudge_pending_jobs(
    settings: Settings = default_settings,
    profile: Profile | None = None,
    skip_pdf: bool = False,
) -> tuple[int, int, int]:
    """Reavalia todas as vagas com llm_status='PENDING' no SQLite sem re-executar scrapers."""
    user_config = load_search_config()
    effective_settings = user_config.apply_to_settings(settings)
    effective_profile = profile or user_config.to_profile()

    with log_context(run_id=run_id_var.get() or "rejudge", stage="rejudge"):
        started = time.perf_counter()
        engine = init_db(effective_settings.database_path)
        with Session(engine) as session:
            pendentes = get_pending_llm_jobs(session)
            if not pendentes:
                logger.info("✅ Nenhuma vaga com avaliação LLM pendente no banco.")
                return 0, 0, 0

            logger.info(f"🔄 Reavaliando {len(pendentes)} vagas pendentes...")
            aprovadas, rejeitadas, ainda_pendentes = _avaliar_e_persistir(
                session, pendentes, effective_settings, effective_profile, "Rejudge Pendentes", user_config.blacklisted_companies
            )

        if not skip_pdf:
            export_pdfs_from_db(effective_settings)
        duration_ms = round((time.perf_counter() - started) * 1000, 2)
        logger.info(
            f"Rejudge finalizado (aprovadas={aprovadas}, rejeitadas={rejeitadas}, pendentes={ainda_pendentes})",
            extra={"event": "pipeline_rejudge", "duration_ms": duration_ms, "status": "ok"},
        )
        return aprovadas, rejeitadas, ainda_pendentes


def _build_run_config_snapshot(
    settings: Settings,
    profile: Profile,
    providers_filter: list[str] | None,
) -> str:
    active_names = [prov.provider_name for prov in ProviderRegistry.get_active_providers(settings)]
    if providers_filter:
        filtro_lower = {nome.strip().lower() for nome in providers_filter}
        active_names = [nome for nome in active_names if nome.lower() in filtro_lower]

    payload = {
        "providers_selected": active_names,
        "use_proxy": settings.usar_proxy,
        "use_llm": settings.usar_filtro_llm,
        "senioridade_filtro": settings.senioridade_filtro,
        "apenas_remoto": settings.apenas_remoto,
        "threshold_minimo_match": settings.threshold_minimo_match,
        "max_anos_experiencia": settings.max_anos_experiencia,
        "filtro_tempo": settings.filtro_tempo.value,
        "localizacoes_linkedin": list(settings.localizacoes_linkedin),
        "queries_jobs": list(profile.queries_jobs),
        "queries_ats": list(profile.queries_ats),
        "termos_cargo_inhire": list(profile.termos_cargo_inhire),
    }
    return json.dumps(payload, ensure_ascii=False)


def run_pipeline(
    settings: Settings = default_settings,
    profile: Profile | None = None,
    providers_filter: list[str] | None = None,
    skip_pdf: bool = False,
    use_user_config: bool = True,
) -> dict[str, int]:
    """Executa o pipeline completo: coleta -> deduplicação SQLite -> filtro/LLM -> PDF."""
    user_config = load_search_config() if use_user_config else None
    effective_settings = user_config.apply_to_settings(settings) if user_config else settings
    effective_profile = profile or (user_config.to_profile() if user_config else DEFAULT_PROFILE)
    blacklisted = user_config.blacklisted_companies if user_config else None

    pipeline_started = time.perf_counter()
    engine = init_db(effective_settings.database_path)

    with Session(engine) as session:
        run_row = ScrapeRunRow(
            started_at=datetime.now(UTC),
            status="RUNNING",
            config_snapshot_json=_build_run_config_snapshot(effective_settings, effective_profile, providers_filter),
        )
        session.add(run_row)
        session.commit()

        with log_context(run_id=run_id_var.get() or f"cli-{run_row.id}"):
            with timed_stage("proxy_init"):
                _inicializar_proxy_pool(effective_settings)
            try:
                known_evaluated = load_evaluated_job_keys(session)
                query_stats_collector = QueryStatsCollector()
                with timed_stage("provider_fetch"):
                    jobs_coletados, nomes_provedores, erros = _coletar_vagas_concorrente(
                        effective_settings,
                        effective_profile,
                        providers_filter,
                        known_evaluated,
                        query_stats=query_stats_collector,
                    )
                with timed_stage("sqlite_upsert"):
                    upsert_result = upsert_scraped_jobs(session, jobs_coletados, scrape_run_id=run_row.id)
                    novas_count = len(upsert_result.newly_inserted)
                    requeued_count, puladas_count = len(upsert_result.requeued_existing), len(upsert_result.already_evaluated)
                    logger.info(
                        f"🗄️ [SQLITE] {novas_count} novas | {requeued_count} existentes sem avaliação/pendentes | {puladas_count} já avaliadas (puladas)."
                    )
                with timed_stage("evaluation"):
                    aprovadas, rejeitadas, pendentes = _avaliar_e_persistir(
                        session, upsert_result.to_evaluate, effective_settings, effective_profile, "Pipeline Unificado", blacklisted
                    )
                save_scrape_query_stats(session, run_row.id, query_stats_collector.snapshot(), commit=False)
                complete_scrape_run(
                    session,
                    run_row,
                    providers=nomes_provedores,
                    total_fetched=len(jobs_coletados),
                    total_new=novas_count,
                    total_approved=aprovadas,
                    total_rejected=rejeitadas,
                    error_log=redact_sensitive_text("\n".join(erros)),
                )
            except Exception:
                fail_scrape_run(session, run_row, redact_sensitive_text(traceback.format_exc()))
                raise
            if not skip_pdf:
                with timed_stage("pdf_export"):
                    export_pdfs_from_db(effective_settings)
            total_ms = round((time.perf_counter() - pipeline_started) * 1000, 2)
            logger.info(
                f"✨ Pipeline finalizado! Aprovadas: {aprovadas} | Rejeitadas: {rejeitadas} | Pendentes: {pendentes}",
                extra={"event": "pipeline_complete", "duration_ms": total_ms, "status": "COMPLETED"},
            )
            return {
                "fetched": len(jobs_coletados),
                "new": novas_count,
                "requeued_existing": requeued_count,
                "new_or_pending": len(upsert_result.to_evaluate),
                "skipped_existing": puladas_count,
                "approved": aprovadas,
                "rejected": rejeitadas,
                "pending_llm": pendentes,
            }
