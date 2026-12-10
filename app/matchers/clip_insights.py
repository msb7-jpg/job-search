"""Advisory AI match assessment for manually pasted or clipped job postings."""

import re

from pydantic import BaseModel, Field

from app.core.config import Settings, settings as default_settings
from app.core.logging import logger
from app.core.user_config import load_search_config
from app.llm.client import extract_json_payload, post_chat_completion
from app.llm.job_clipper import ClippedJobFields, parse_clipped_job_with_llm
from app.matchers.resume_matcher import avaliar_compatibilidade
from app.models.job import JobItem
from app.models.profile import DEFAULT_MASTER_PROFILE_PATH, load_master_profile
from app.shared.html_formatter import html_to_markdown

_MAX_DESC_CHARS = 3_500
_TOKEN_RE = re.compile(r"[a-zA-Z0-9À-ÿ]{3,}")
_HTML_OVERLAP_MIN_RATIO = 0.4
_EMPTY_PROFILE_NOTE = "Configure your Master Profile to unlock full AI match scoring and skill gap insights."


class ClippedJobAnalysis(BaseModel):
    """Combined structured extraction, Layer 1 match, and advisory LLM match assessment."""

    extracted: ClippedJobFields
    description_md: str
    layer1_score: int = 0
    llm_score: int = 0
    llm_status: str = "APPROVED"
    llm_approved: bool = True
    llm_reasoning: str = ""
    matched_skills: list[str] = Field(default_factory=list)
    missing_skills: list[str] = Field(default_factory=list)


def _merge_skills(primary: list[str], secondary: list[str], limit: int = 16) -> list[str]:
    seen: set[str] = set()
    merged: list[str] = []
    for skill in [*primary, *secondary]:
        cleaned = str(skill or "").strip()
        lowered = cleaned.lower()
        if cleaned and lowered not in seen:
            seen.add(lowered)
            merged.append(cleaned)
    return merged[:limit]


def _extract_skill_list(raw_value: object) -> list[str]:
    if not isinstance(raw_value, list):
        return []
    return _merge_skills([str(item) for item in raw_value], [])


def _html_matches_raw_text(formatted_html_md: str, raw_text: str) -> bool:
    """Return True only when converted HTML shares substantial token overlap with raw_text."""
    html_tokens = {token.lower() for token in _TOKEN_RE.findall(formatted_html_md)}
    raw_tokens = {token.lower() for token in _TOKEN_RE.findall(raw_text)}
    if not html_tokens or not raw_tokens:
        return False
    shared_count = len(html_tokens & raw_tokens)
    overlap_ratio = shared_count / min(len(html_tokens), len(raw_tokens))
    return overlap_ratio >= _HTML_OVERLAP_MIN_RATIO


def _run_advisory_llm_insights(
    *,
    extracted: ClippedJobFields,
    description_md: str,
    profile_summary: str,
    settings: Settings,
) -> tuple[int, str, list[str], list[str], str, bool]:
    """Return (llm_score, llm_reasoning, llm_matched, llm_missing, llm_status, llm_approved)."""
    system_prompt = (
        "You are a concise, honest senior career advisor evaluating a manually pasted job posting against the candidate's profile.\n"
        "This assessment is ADVISORY ONLY — never reject or dismiss the opportunity; instead, give an accurate 0-100 match score, "
        "a crisp 2-3 sentence assessment in the same language as the job posting (highlighting strongest fit points and any seniority/stack/location caveats), "
        "and clear matched_skills and missing_skills lists grounded strictly in the candidate profile.\n\n"
        f"=== CANDIDATE PROFILE ===\n{profile_summary}\n\n"
        "Respond ONLY with a valid JSON object matching this exact schema:\n"
        "{\n"
        '  "score_llm": 0 to 100,\n'
        '  "reasoning": "2-3 concise sentences explaining the match strength and any caveats",\n'
        '  "matched_skills": ["Skills present in BOTH the job and the candidate profile"],\n'
        '  "missing_skills": ["Important skills requested by the job that are absent from the candidate profile"]\n'
        "}"
    )
    user_prompt = (
        f"Title: {extracted.title}\n"
        f"Company: {extracted.company}\n"
        f"Location: {extracted.location}\n"
        f"Work Model: {extracted.work_model.value}\n"
        f"Seniority: {extracted.seniority.value}\n"
        f"Compensation: {extracted.compensation_summary or 'N/A'}\n\n"
        f"=== JOB DESCRIPTION ===\n{description_md[:_MAX_DESC_CHARS]}"
    )

    payload = {
        "model": settings.llm_model_name,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": 0.1,
        "max_tokens": 700,
        "chat_template_kwargs": {"enable_thinking": False},
        "response_format": {"type": "json_object"},
    }

    try:
        raw_response = post_chat_completion(
            base_url=settings.llm_base_url,
            api_key=settings.llm_api_key,
            payload=payload,
            timeout=settings.llm_timeout,
        )
    except Exception as exc:
        logger.warning(f"⚠️ [CLIP-INSIGHTS] Advisory LLM evaluation failed for '{extracted.title}': {exc}")
        return (0, "Avaliação de IA pendente (servidor LLM indisponível).", [], [], "PENDING", False)

    parsed = extract_json_payload(raw_response)
    if not parsed or "score_llm" not in parsed:
        logger.warning(f"⚠️ [CLIP-INSIGHTS] Advisory LLM returned invalid JSON for '{extracted.title}'.")
        return (0, "Avaliação de IA pendente (resposta JSON inválida do LLM).", [], [], "PENDING", False)

    raw_score = parsed.get("score_llm", 0)
    score_int = max(0, min(100, int(raw_score))) if isinstance(raw_score, int | float) else 0
    reasoning = str(parsed.get("reasoning") or "").strip()
    llm_matched = _extract_skill_list(parsed.get("matched_skills"))
    llm_missing = _extract_skill_list(parsed.get("missing_skills"))
    return (score_int, reasoning, llm_matched, llm_missing, "APPROVED", True)


def analyze_clipped_job(
    raw_text: str,
    url: str = "",
    raw_html: str = "",
    *,
    settings: Settings = default_settings,
) -> ClippedJobAnalysis:
    """Extract structured job fields, run Layer 1 keyword match, and compute advisory AI insights."""
    extracted = parse_clipped_job_with_llm(raw_text, url, settings=settings)
    formatted_html_md = html_to_markdown(raw_html) if raw_html.strip() else ""
    use_html_md = bool(formatted_html_md) and _html_matches_raw_text(formatted_html_md, raw_text)
    description_md = formatted_html_md if use_html_md else extracted.description_md

    probe_item = JobItem(
        job_id="preview",
        provider="ManualPaste",
        titulo=extracted.title,
        empresa=extracted.company,
        localizacao=extracted.location,
        senioridade=extracted.seniority,
        modelo_trabalho=extracted.work_model,
        link=url.strip() or "clip://preview",
        descricao_completa=description_md,
    )
    search_profile = load_search_config().to_profile()
    layer1_match = avaliar_compatibilidade(probe_item, search_profile)
    layer1_score = layer1_match.perfil.score_porcentagem if layer1_match.perfil else 0
    layer1_skills = layer1_match.perfil.habilidades_compativeis if layer1_match.perfil else []

    master_profile = load_master_profile(DEFAULT_MASTER_PROFILE_PATH)
    profile_summary = master_profile.to_llm_summary_text().strip()
    if not profile_summary:
        return ClippedJobAnalysis(
            extracted=extracted,
            description_md=description_md,
            layer1_score=layer1_score,
            llm_score=layer1_score,
            llm_status="APPROVED",
            llm_approved=True,
            llm_reasoning=_EMPTY_PROFILE_NOTE,
            matched_skills=layer1_skills,
            missing_skills=[],
        )

    llm_score, llm_reasoning, llm_matched, llm_missing, llm_status, llm_approved = _run_advisory_llm_insights(
        extracted=extracted,
        description_md=description_md,
        profile_summary=profile_summary,
        settings=settings,
    )
    merged_matched = _merge_skills(layer1_skills, llm_matched)
    matched_lower = {skill.lower() for skill in merged_matched}
    filtered_missing = [skill for skill in llm_missing if skill.lower() not in matched_lower]

    return ClippedJobAnalysis(
        extracted=extracted,
        description_md=description_md,
        layer1_score=layer1_score,
        llm_score=llm_score,
        llm_status=llm_status,
        llm_approved=llm_approved,
        llm_reasoning=llm_reasoning,
        matched_skills=merged_matched,
        missing_skills=filtered_missing,
    )
