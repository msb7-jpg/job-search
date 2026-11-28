import time

from app.core.config import Settings
from app.core.logging import logger
from app.llm.client import check_llm_health
from app.matchers.llm_matcher import (
    avaliar_vaga_com_llm,
    carregar_texto_curriculo,
)
from app.models.job import JobItem


def executar_teste_llm() -> None:
    """Função standalone para testar conexão e avaliação com o endpoint configurado."""
    cfg = Settings()
    logger.info(f"Iniciando smoke test LLM Judge (base_url={cfg.llm_base_url}, model={cfg.llm_model_name})")

    ativo, modelo_detectado = check_llm_health(cfg.llm_base_url, cfg.llm_api_key, timeout=4)
    if not ativo:
        logger.error(f"Servidor LLM em {cfg.llm_base_url} não respondeu ao endpoint /models.")
        return

    logger.info(f"Conexão LLM bem-sucedida (modelo detectado: {modelo_detectado}).")

    vaga_teste = JobItem(
        job_id="test_001",
        titulo="Desenvolvedor Python Júnior (Remoto)",
        empresa="Tech Innovations Brasil",
        localizacao="Remoto - Brasil",
        link="https://linkedin.com/jobs/view/test-001",
        descricao_completa=(
            "Buscamos desenvolvedor Python Júnior com até 2 anos de experiência para atuar com Django, "
            "FastAPI e PostgreSQL em regime 100% remoto para todo o Brasil. Desejável conhecimento em Vue.js ou React."
        ),
    )

    curriculo = carregar_texto_curriculo(cfg.caminho_curriculo_md)
    logger.info(f"Avaliando vaga de teste: {vaga_teste.titulo} ({vaga_teste.empresa})")

    inicio = time.perf_counter()
    resultado = avaliar_vaga_com_llm(
        vaga=vaga_teste,
        texto_curriculo=curriculo,
        base_url=cfg.llm_base_url,
        model_name=cfg.llm_model_name,
        api_key=cfg.llm_api_key,
        max_anos_experiencia=cfg.max_anos_experiencia,
        timeout=cfg.llm_timeout,
    )
    duration_ms = round((time.perf_counter() - inicio) * 1000, 2)

    logger.info(
        f"Resultado smoke test: aprovado={resultado.aprovado} score={resultado.score_llm}/100 "
        f"nivel={resultado.nivel_detectado} status={resultado.status}",
        extra={"event": "llm_smoke", "duration_ms": duration_ms, "status": resultado.status},
    )


if __name__ == "__main__":
    executar_teste_llm()
