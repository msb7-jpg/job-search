"""Jinja2-backed PDF and Markdown report exporters for qualified and rejected jobs."""

from datetime import datetime
from pathlib import Path
from typing import Any

from jinja2 import Environment, FileSystemLoader, select_autoescape

from app.core.logging import logger
from app.models.job import JobItem
from app.shared.pdf import render_html_to_pdf

_TEMPLATES_DIR = Path(__file__).resolve().parent / "templates"
_HIGHLIGHT_KEYWORDS = ("desenvolver", "atuar", "requisito", "experiência", "conhecimento", "responsab", "tecnolog")

PROVIDER_BADGE_COLORS: dict[str, tuple[str, str]] = {
    "linkedin": ("#0a66c2", "#ffffff"),
    "gupy": ("#7c3aed", "#ffffff"),
    "inhire": ("#059669", "#ffffff"),
    "ci&t": ("#dc2626", "#ffffff"),
    "fullstack": ("#0284c7", "#ffffff"),
}

_jinja_env = Environment(
    loader=FileSystemLoader(str(_TEMPLATES_DIR)),
    autoescape=select_autoescape(["html", "j2"]),
)


def _format_report_date(data_str: str | None = None) -> str:
    return data_str or datetime.now().strftime("%d/%m/%Y")


def _provider_colors(provider: str) -> tuple[str, str]:
    key = (provider or "").strip().lower()
    if key in PROVIDER_BADGE_COLORS:
        return PROVIDER_BADGE_COLORS[key]
    for registered, colors in PROVIDER_BADGE_COLORS.items():
        if registered in key or key in registered:
            return colors
    return ("#475569", "#ffffff")


def _build_qualified_card(job: JobItem) -> dict[str, Any]:
    bg_color, text_color = _provider_colors(job.provider)
    heuristic_score = job.match_curriculo.score_maximo if job.match_curriculo else 0
    llm_eval = job.match_curriculo.avaliacao_llm if job.match_curriculo else None
    llm_score = llm_eval.score_llm if llm_eval else heuristic_score
    llm_reasoning = (
        llm_eval.justificativa if llm_eval and llm_eval.justificativa else "Aprovada pelos critérios de match e elegibilidade do currículo."
    )
    llm_level = llm_eval.nivel_detectado if llm_eval and llm_eval.nivel_detectado else "Júnior / Entry-Level"

    skills = sorted(set(job.match_curriculo.perfil.habilidades_compativeis)) if (job.match_curriculo and job.match_curriculo.perfil) else []
    raw_desc = (job.descricao_completa or job.descricao_resumida or "").strip()
    display_desc = raw_desc[:800].rsplit(" ", 1)[0] + "..." if len(raw_desc) > 800 else raw_desc
    highlights = [
        line.strip() for line in raw_desc.split("\n") if len(line.strip()) > 35 and any(kw in line.lower() for kw in _HIGHLIGHT_KEYWORDS)
    ][:3]

    return {
        "bg_color": bg_color,
        "text_color": text_color,
        "provider": str(job.provider),
        "posted_at": job.data_postagem,
        "location": job.localizacao,
        "heuristic_score": heuristic_score,
        "llm_score": llm_score,
        "title": job.titulo,
        "company": job.empresa,
        "llm_level": llm_level,
        "llm_reasoning": llm_reasoning,
        "skills": skills,
        "description": display_desc or "Descrição detalhada não informada pelo anunciante.",
        "highlights": highlights,
        "link": job.link,
    }


def gerar_relatorio_qualificadas_pdf(
    vagas: list[JobItem],
    caminho_pdf: Path,
    data_str: str | None = None,
) -> Path:
    """Render an executive PDF report for qualified jobs."""
    template = _jinja_env.get_template("qualified_jobs.html.j2")
    rendered_html = template.render(
        formatted_date=_format_report_date(data_str),
        cards=[_build_qualified_card(job) for job in vagas],
    )
    return render_html_to_pdf(rendered_html, caminho_pdf)


def gerar_relatorio_rejeitadas_pdf(
    vagas_rejeitadas: list[JobItem],
    caminho_pdf: Path,
    data_str: str | None = None,
) -> Path:
    """Render an audit PDF report for rejected jobs and discard reasons."""
    total = len(vagas_rejeitadas)
    seniority_count = sum(
        1 for job in vagas_rejeitadas if any(term in (job.motivo_descarte or "").lower() for term in ("senior", "pleno", "ano", "mentor"))
    )
    location_count = sum(
        1
        for job in vagas_rejeitadas
        if any(term in (job.motivo_descarte or "").lower() for term in ("local", "presencial", "país", "portugal", "vietna", "eua"))
    )
    stack_count = max(total - (seniority_count + location_count), 0)

    cards = []
    for job in vagas_rejeitadas:
        bg_color, text_color = _provider_colors(job.provider)
        cards.append(
            {
                "bg_color": bg_color,
                "text_color": text_color,
                "provider": str(job.provider),
                "layer": job.camada_descarte or "Filtro Heurístico / LLM",
                "location": job.localizacao,
                "title": job.titulo,
                "company": job.empresa,
                "reason": job.motivo_descarte or "Incompatível com os requisitos de experiência ou modalidade.",
                "link": job.link,
            }
        )

    template = _jinja_env.get_template("rejected_jobs.html.j2")
    rendered_html = template.render(
        formatted_date=_format_report_date(data_str),
        metrics={"total": total, "seniority": seniority_count, "location": location_count, "stack": stack_count},
        cards=cards,
    )
    return render_html_to_pdf(rendered_html, caminho_pdf)


def gerar_relatorio_rejeitadas_markdown(
    vagas_rejeitadas: list[JobItem],
    caminho_md: Path,
    data_str: str | None = None,
) -> Path:
    """Write a Markdown audit report of rejected jobs and discard reasons."""
    formatted_date = _format_report_date(data_str)
    lines = [
        f"# 🛡️ Relatório de Auditoria de Vagas Rejeitadas - {formatted_date}\n",
        "Este documento registra todas as oportunidades filtradas e descartadas pelo pipeline, detalhando a camada "
        "de bloqueio e a justificativa semântica/heurística aplicada para proteger o foco do candidato.\n",
        f"> **Total de Vagas Descartadas:** {len(vagas_rejeitadas)}\n",
        "---\n",
    ]

    for index, job in enumerate(vagas_rejeitadas, 1):
        layer = job.camada_descarte or "Filtro Heurístico / LLM"
        reason = job.motivo_descarte or "Incompatível com o perfil desejado."
        lines.extend(
            [
                f"### {index}. [{job.provider}] {job.titulo} ({job.empresa})",
                f"- **Localização**: {job.localizacao} | **Postagem**: {job.data_postagem}",
                f"- **Camada de Bloqueio**: `{layer}`",
                f"- **Diagnóstico / Justificativa**: {reason}",
                f"- 🔗 [Ver vaga no {job.provider}]({job.link})\n",
            ]
        )

    caminho_md.parent.mkdir(parents=True, exist_ok=True)
    caminho_md.write_text("\n".join(lines), encoding="utf-8")
    logger.info(f"📄 [PDF-EXPORTER] Relatório Markdown de rejeitadas gerado em '{caminho_md}'.")
    return caminho_md
