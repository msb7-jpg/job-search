import re

from app.core.config import Settings
from app.models.enums import MatchLevelEnum, SeniorityEnum, WorkModelEnum
from app.models.job import JobItem
from app.models.match import ProfileMatch, ResumeMatch
from app.profiles.base import Profile
from app.shared.classifiers import avaliar_pre_filtro_job_bruto, classificar_modelo_trabalho, classificar_senioridade


def calcular_nivel_match(score: int) -> MatchLevelEnum:
    if score >= 80:
        return MatchLevelEnum.EXCELENTE
    if score >= 60:
        return MatchLevelEnum.ALTO
    if score >= 40:
        return MatchLevelEnum.MEDIO
    return MatchLevelEnum.BAIXO


def calcular_perfil_match(texto: str, perfil: Profile) -> ProfileMatch:
    texto_lower = texto.lower()
    habilidades_encontradas: set[str] = set()

    for keyword, nome_habilidade in perfil.skills_map.items():
        padrao_regex = r"\b" + re.escape(keyword) + r"\b"
        if re.search(padrao_regex, texto_lower):
            habilidades_encontradas.add(nome_habilidade)

    habilidades_lista = sorted(habilidades_encontradas)
    pontos_acumulados = 0

    for regra in perfil.regras_pontuacao:
        if regra.requer_todos:
            if all(habilidade in habilidades_encontradas for habilidade in regra.skills):
                pontos_acumulados += regra.pontos
        elif any(habilidade in habilidades_encontradas for habilidade in regra.skills):
            pontos_acumulados += regra.pontos

    tem_habilidade_primaria = perfil.primary_skill in habilidades_encontradas if perfil.primary_skill is not None else True

    score_calculado = min(100, max(15, pontos_acumulados)) if tem_habilidade_primaria else min(50, pontos_acumulados)

    return ProfileMatch(
        nome_perfil=perfil.name,
        score_porcentagem=score_calculado,
        nivel=calcular_nivel_match(score_calculado),
        habilidades_compativeis=habilidades_lista,
        total_habilidades_encontradas=len(habilidades_lista),
    )


def avaliar_compatibilidade(
    item: JobItem,
    perfil: Profile,
) -> ResumeMatch:
    texto_analise = f"{item.titulo} {item.descricao_completa or item.descricao_resumida}"
    perfil_match = calcular_perfil_match(texto_analise, perfil)
    return ResumeMatch(perfil=perfil_match)


TECNOLOGIAS_CONCORRENTES_MAP: dict[str, str] = {
    r"\bjava\b": "Java",
    r"\bspring(?:-boot)?\b": "Spring Boot",
    r"\bc#\b|\bcsharp\b": "C#",
    r"\b\.net\b|\bdotnet\b": ".NET",
    r"\bphp\b": "PHP",
    r"\blaravel\b": "Laravel",
    r"\bruby\b": "Ruby",
    r"\brails\b|\bruby on rails\b": "Ruby on Rails",
    r"\bangular\b": "Angular",
    r"\bgolang\b": "Go",
    r"\bswift\b": "Swift",
    r"\bkotlin\b": "Kotlin",
    r"\bflutter\b": "Flutter",
    r"\bsap\b": "SAP",
    r"\bsalesforce\b": "Salesforce",
    r"\bc\+\+\b": "C++",
    r"\brust\b": "Rust",
    r"\bscala\b": "Scala",
}


def gerar_diagnostico_descarte_keywords(
    item: JobItem,
    match_curriculo: ResumeMatch | None,
    threshold: int,
) -> str:
    texto_analise = f"{item.titulo} {item.descricao_completa or item.descricao_resumida}".lower()

    # 1. Habilidades compatíveis encontradas
    habilidades_encontradas: set[str] = set()
    if match_curriculo and match_curriculo.perfil:
        habilidades_encontradas.update(match_curriculo.perfil.habilidades_compativeis)

    score_max = match_curriculo.score_maximo if match_curriculo else 0

    # 2. Tecnologias essenciais do perfil do candidato que faltavam na vaga
    faltando_essenciais: list[str] = []
    if "Python" not in habilidades_encontradas:
        faltando_essenciais.append("Python (Linguagem Principal)")
    if not any(fw in habilidades_encontradas for fw in ["Django", "FastAPI", "Flask"]):
        faltando_essenciais.append("Framework Web Python (Django/FastAPI/Flask)")
    if not any(fw in habilidades_encontradas for fw in ["Vue.js", "React.js", "TypeScript"]):
        faltando_essenciais.append("Frontend Moderno (Vue.js/React.js/TypeScript)")

    # 3. Tecnologias concorrentes / outras stacks identificadas no texto da vaga
    concorrentes_detectadas: set[str] = set()
    for padrao, nome_tech in TECNOLOGIAS_CONCORRENTES_MAP.items():
        if re.search(padrao, texto_analise):
            concorrentes_detectadas.add(nome_tech)

    partes: list[str] = [f"Compatibilidade insuficiente com o currículo (Score: {score_max}% < {threshold}%)."]

    if habilidades_encontradas:
        partes.append(f"Tecnologias compatíveis identificadas: {', '.join(sorted(habilidades_encontradas))}.")
    else:
        partes.append("Nenhuma tecnologia compatível com seu perfil foi identificada na descrição.")

    if faltando_essenciais:
        partes.append(f"Tecnologias essenciais ausentes na vaga: {', '.join(faltando_essenciais)}.")

    if concorrentes_detectadas:
        partes.append(f"Foco técnico da vaga identificado em outra stack: {', '.join(sorted(concorrentes_detectadas))}.")

    return " ".join(partes)


def aplicar_camada_1[RowT](
    pares: list[tuple[RowT, JobItem]],
    settings: Settings,
    profile: Profile,
    blacklisted_companies: list[str] | None = None,
) -> tuple[list[tuple[RowT, JobItem]], list[tuple[RowT, JobItem]]]:
    """Aplica pré-filtro heurístico, senioridade, modalidade e score de keywords."""
    threshold = settings.threshold_minimo_match
    aprovados: list[tuple[RowT, JobItem]] = []
    rejeitados: list[tuple[RowT, JobItem]] = []

    for row, job_item in pares:
        if job_item.camada_descarte or job_item.motivo_descarte:
            rejeitados.append((row, job_item))
            continue

        aprovado_pre, motivo_pre = avaliar_pre_filtro_job_bruto(
            titulo=job_item.titulo,
            localizacao=job_item.localizacao,
            apenas_remoto=settings.apenas_remoto,
            senioridade_filtro=settings.senioridade_filtro,
            empresa=job_item.empresa,
            descricao=job_item.descricao_completa or job_item.descricao_resumida,
            blacklisted_companies=blacklisted_companies,
        )
        if not aprovado_pre:
            job_item.camada_descarte = "Camada 1 - Pré-Filtro Heurístico"
            job_item.motivo_descarte = f"Descarte no pré-filtro inicial: {motivo_pre}."
            rejeitados.append((row, job_item))
            continue

        texto_descricao = job_item.descricao_completa or job_item.descricao_resumida
        if texto_descricao:
            job_item.senioridade = classificar_senioridade(
                titulo=job_item.titulo,
                descricao=texto_descricao,
                padrao_junior=False,
            )
            job_item.modelo_trabalho = classificar_modelo_trabalho(
                titulo=job_item.titulo,
                localizacao=job_item.localizacao,
                descricao=texto_descricao,
                padrao_remoto=(job_item.modelo_trabalho == WorkModelEnum.REMOTO),
            )

        if settings.senioridade_filtro == "JUNIOR" and job_item.senioridade in (SeniorityEnum.SENIOR, SeniorityEnum.PLENO):
            job_item.camada_descarte = "Camada 1 - Heurística de Senioridade"
            job_item.motivo_descarte = (
                f"Senioridade classificada como {job_item.senioridade.value} (excede o limite de Júnior/Entry-Level)."
            )
            rejeitados.append((row, job_item))
            continue

        if settings.apenas_remoto and job_item.modelo_trabalho != WorkModelEnum.REMOTO:
            job_item.camada_descarte = "Camada 1 - Heurística de Local/Modelo"
            job_item.motivo_descarte = f"Modelo de trabalho classificado como {job_item.modelo_trabalho.value} (não é 100% remoto viável)."
            rejeitados.append((row, job_item))
            continue

        job_item.match_curriculo = avaliar_compatibilidade(job_item, perfil=profile)
        if job_item.match_curriculo.score_maximo >= threshold:
            aprovados.append((row, job_item))
        else:
            job_item.camada_descarte = "Camada 1 - Score de Keywords"
            job_item.motivo_descarte = gerar_diagnostico_descarte_keywords(
                item=job_item,
                match_curriculo=job_item.match_curriculo,
                threshold=threshold,
            )
            rejeitados.append((row, job_item))

    return aprovados, rejeitados
