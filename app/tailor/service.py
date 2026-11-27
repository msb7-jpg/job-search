import re

import requests

from app.core.config import Settings, settings as default_settings
from app.matchers.llm_matcher import _extrair_json_resposta, _montar_headers_llm
from app.tailor.models import MasterProfile, TailoredDiff, VerificationWarning
from app.tailor.scoring import compute_ats_breakdown
from app.tailor.text_utils import normalize_text, term_in_text

_NUMBER_RE = re.compile(r"\b\d+(?:[.,]\d+)?%?\b")

_PT_STOPWORDS = frozenset(
    {
        "vaga",
        "requisitos",
        "experiência",
        "desenvolvimento",
        "conhecimento",
        "empresa",
        "trabalho",
        "remoto",
        "híbrido",
        "benefícios",
        "candidato",
        "atuação",
        "com",
        "para",
        "como",
    }
)


class TailorGenerationError(RuntimeError):
    @classmethod
    def empty_profile(cls) -> "TailorGenerationError":
        return cls("MasterProfile está vazio. Faça o parse ou preencha seu perfil primeiro.")

    @classmethod
    def llm_failed(cls, exc: Exception) -> "TailorGenerationError":
        return cls(f"Erro ao chamar LLM para tailoring: {exc}")

    @classmethod
    def invalid_json(cls) -> "TailorGenerationError":
        return cls("O LLM não retornou JSON válido para o TailoredDiff.")


def detect_jd_language(text: str) -> str:
    """Detecta de forma determinística se o texto está majoritariamente em português ou inglês."""
    words = re.findall(r"[a-záéíóúâêôãõç]+", (text or "").lower())
    pt_hits = sum(1 for word in words if word in _PT_STOPWORDS)
    return "pt" if pt_hits >= 3 else "en"


def _detect_profile_language(profile: MasterProfile) -> str:
    sample_parts = [profile.default_summary, *profile.all_experience_bullets().values()]
    return detect_jd_language("\n".join(part for part in sample_parts if part))


def _normalize_rewrites(profile: MasterProfile, diff: TailoredDiff) -> None:
    """Garante que bullets reescritos estejam selecionados e remove reescritas idênticas ao original."""
    original_bullets = profile.all_experience_bullets()
    if diff.bullet_rewrites:
        merged_ids = list(dict.fromkeys([*diff.selected_bullet_ids, *diff.bullet_rewrites.keys()]))
        diff.selected_bullet_ids = merged_ids

    noop_ids = [
        bullet_id
        for bullet_id, rewrite in diff.bullet_rewrites.items()
        if bullet_id in original_bullets and normalize_text(rewrite.text) == normalize_text(original_bullets[bullet_id])
    ]
    for bullet_id in noop_ids:
        del diff.bullet_rewrites[bullet_id]


def verify_tailored_diff(profile: MasterProfile, diff: TailoredDiff) -> list[VerificationWarning]:
    """Checagem determinística anti-alucinação e deduplicação global de reescritas."""
    original_bullets = profile.all_experience_bullets()
    warnings: list[VerificationWarning] = []
    seen_unknown: set[str] = set()

    for bullet_id in [*diff.selected_bullet_ids, *diff.bullet_rewrites.keys()]:
        if bullet_id not in original_bullets and bullet_id not in seen_unknown:
            seen_unknown.add(bullet_id)
            tailored_text = diff.bullet_rewrites[bullet_id].text if bullet_id in diff.bullet_rewrites else ""
            warnings.append(
                VerificationWarning(
                    bullet_id=bullet_id,
                    warning_type="unknown_bullet_id",
                    details=f"Bullet ID '{bullet_id}' não existe no MasterProfile.",
                    original_text="",
                    tailored_text=tailored_text,
                )
            )

    same_language = _detect_profile_language(profile) == diff.language
    effective_map = diff.effective_bullets(original_bullets)
    skill_groups = diff.selected_skill_groups or profile.skill_groups
    skills_text = " ".join(skill for group in skill_groups for skill in group.skills)

    for bullet_id, rewrite in diff.bullet_rewrites.items():
        if bullet_id not in original_bullets:
            continue

        orig_text = original_bullets[bullet_id]
        orig_nums = set(_NUMBER_RE.findall(orig_text))
        new_nums = set(_NUMBER_RE.findall(rewrite.text)) - orig_nums
        if new_nums:
            warnings.append(
                VerificationWarning(
                    bullet_id=bullet_id,
                    warning_type="new_number",
                    details=f"Novos números/métricas introduzidos pela IA: {', '.join(sorted(new_nums))}",
                    original_text=orig_text,
                    tailored_text=rewrite.text,
                )
            )

        if not same_language:
            continue

        if not rewrite.reason.strip():
            warnings.append(
                VerificationWarning(
                    bullet_id=bullet_id,
                    warning_type="redundant_rewrite",
                    details="Reescrita no mesmo idioma sem justificativa explícita.",
                    original_text=orig_text,
                    tailored_text=rewrite.text,
                )
            )
            continue

        target_term = rewrite.target_term.strip()
        if target_term:
            other_bullets_text = " ".join(text for other_id, text in effective_map.items() if other_id != bullet_id)
            already_covered_norm = normalize_text(f"{orig_text} {other_bullets_text} {skills_text}")
            if term_in_text(target_term, already_covered_norm):
                warnings.append(
                    VerificationWarning(
                        bullet_id=bullet_id,
                        warning_type="redundant_rewrite",
                        details=f"Termo '{target_term}' já está coberto no bullet original, em outro bullet selecionado ou nas skills.",
                        original_text=orig_text,
                        tailored_text=rewrite.text,
                    )
                )

    return warnings


def generate_tailored_diff(
    profile: MasterProfile,
    job_title: str,
    company: str,
    description_md: str,
    include_cover_letter: bool = False,
    settings: Settings = default_settings,
) -> tuple[TailoredDiff, list[VerificationWarning]]:
    """Gera um TailoredDiff estruturado via LLM com seleção verbatim por padrão e rubrica híbrida."""
    has_profile_content = bool(profile.experiences or profile.academic_experiences or profile.default_summary)
    if not has_profile_content:
        raise TailorGenerationError.empty_profile()

    lang = detect_jd_language(f"{job_title}\n{description_md}")
    lang_label = "Portuguese (pt-BR)" if lang == "pt" else "English"

    bullet_catalog = [
        {
            "company": exp.company,
            "role": exp.role,
            "bullets": [{"id": bullet.id, "text": bullet.text, "tags": bullet.tags} for bullet in exp.bullets],
        }
        for exp in profile.experiences
    ]
    academic_catalog = [
        {
            "institution": academic.company,
            "role": academic.role,
            "bullets": [{"id": bullet.id, "text": bullet.text, "tags": bullet.tags} for bullet in academic.bullets],
        }
        for academic in profile.academic_experiences
    ]
    skill_catalog = [{"category": group.category, "skills": group.skills} for group in profile.skill_groups]

    system_prompt = (
        "You are an honest, precision resume tailoring assistant.\n"
        f"Target output language: {lang_label}.\n"
        "You MUST return ONLY a valid JSON object matching this exact schema:\n"
        "{\n"
        f'  "language": "{lang}",\n'
        '  "headline": "concise role title aligned to JD",\n'
        '  "tailored_summary": "2-3 sentence summary aligned to JD using ONLY real facts from the profile",\n'
        '  "selected_skill_groups": [{"category": "...", "skills": ["..."]}],\n'
        '  "selected_bullet_ids": ["existing_bullet_id_1", "existing_bullet_id_2"],\n'
        '  "bullet_rewrites": {\n'
        '    "<existing_bullet_id>": {"text": "...", "reason": "why rewrite is needed", "target_term": "exact JD term surfaced"}\n'
        "  },\n"
        '  "jd_rubric": {\n'
        '    "ats_keywords": ["8-20 concrete technical/domain ATS terms from JD, NO stopwords"],\n'
        '    "required_skills": ["concrete hard skills/tech requested by JD"],\n'
        '    "responsibilities": [{"topic": "concise JD duty", "evidence_bullet_ids": ["matching_bullet_id"]}],\n'
        '    "qualifications": [{"requirement": "degree/language/seniority/compliance requirement", "met": true}]\n'
        "  },\n"
        f'  "cover_letter_md": "{"concise 3-paragraph cover letter" if include_cover_letter else ""}",\n'
        '  "missing_keywords_honest_note": ["skills requested by JD that the candidate does NOT have"]\n'
        "}\n\n"
        "STRICT ANTI-HALLUCINATION, VERBATIM-DEFAULT & GLOBAL DEDUPLICATION RULES:\n"
        "1. NEVER invent companies, dates, degrees, or numeric metrics.\n"
        "2. Put ALL chosen bullet IDs in `selected_bullet_ids` using ONLY exact IDs from the professional or academic catalogs (target a crisp 1-2 page ATS resume).\n"
        "3. VERBATIM BY DEFAULT: leave `bullet_rewrites` EMPTY `{}` for bullets that already fit well in the target language. NEVER paraphrase for style or swap synonyms (e.g. do NOT replace 'alta disponibilidade' with 'estabilidade' or 'fluxos' with 'rotinas').\n"
        "4. HOLISTIC RESUME-WIDE DEDUPLICATION: Before adding ANY entry to `bullet_rewrites` for a JD `target_term`, verify that `target_term` is NOT already present in `tailored_summary`, `selected_skill_groups`, or ANY other bullet in `selected_bullet_ids`. If it is already covered anywhere else in the selected resume, DO NOT rewrite another bullet to repeat it.\n"
        "5. NO FACT AMPUTATION: NEVER delete real technologies, tools, infrastructure specifics, or metrics from an original bullet just because they are absent from the JD.\n"
        "6. Only add an entry to `bullet_rewrites` for: (a) cross-language translation (PT <-> EN), or (b) naturally surfacing an exact JD `target_term` that the candidate genuinely performed in that bullet and that is missing elsewhere in the selected resume, always filling `reason` and `target_term`.\n"
        "7. Include relevant academic experiences and monitorias bullet IDs in `selected_bullet_ids` when they reinforce qualifications for the role.\n"
        "8. In `selected_skill_groups`, ONLY include skills the candidate actually has, reordered to prioritize JD matches.\n"
        "9. Put any JD requirement the candidate lacks into `missing_keywords_honest_note` (never fake it)."
    )

    user_prompt = (
        f"=== TARGET JOB ===\nTitle: {job_title}\nCompany: {company}\nDescription:\n{description_md[:4500]}\n\n"
        f"=== CANDIDATE PROFILE ===\nDefault Summary: {profile.default_summary}\n"
        f"Experiences Catalog: {bullet_catalog}\n"
        f"Academic Experiences & Monitorias Catalog: {academic_catalog}\n"
        f"Skills Catalog: {skill_catalog}\n"
        f"Education: {[edu.model_dump(mode='json') for edu in profile.education]}\n"
        f"Languages: {[lang_item.model_dump(mode='json') for lang_item in profile.languages]}"
    )

    url = f"{settings.llm_base_url.rstrip('/')}/chat/completions"
    try:
        resp = requests.post(
            url,
            headers=_montar_headers_llm(settings.llm_api_key),
            json={
                "model": settings.llm_model_name,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": 0.2,
            },
            timeout=max(settings.llm_timeout, 60),
        )
        resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"]
    except Exception as exc:
        raise TailorGenerationError.llm_failed(exc) from exc

    parsed = _extrair_json_resposta(content)
    if not parsed:
        raise TailorGenerationError.invalid_json()

    diff = TailoredDiff.model_validate(parsed)
    diff.language = lang
    _normalize_rewrites(profile, diff)
    warnings = verify_tailored_diff(profile, diff)
    diff.ats_breakdown = compute_ats_breakdown(
        profile=profile,
        diff=diff,
        job_title=job_title,
        description_md=description_md,
        page_count=1,
        warnings=warnings,
    )
    return diff, warnings
