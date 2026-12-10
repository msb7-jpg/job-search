import json

from app.core.config import Settings, settings as default_settings
from app.llm.client import extract_json_payload, post_chat_completion
from app.models.profile import MasterProfile
from app.shared.language import detect_jd_language
from app.tailor.models import ProgressCallback, TailoredDiff, VerificationWarning
from app.tailor.postprocess import (
    extract_normalized_numbers,
    normalize_diff_tech_terms,
    normalize_pt_first_person_bullets,
    reconcile_selected_skills,
)
from app.tailor.prompts import build_tailor_system_prompt
from app.tailor.scoring import compute_ats_breakdown
from app.tailor.text_utils import normalize_text, term_in_text

_MAX_PROFILE_CATALOG_CHARS = 14_000


class TailorGenerationError(RuntimeError):
    status_code = 400

    @classmethod
    def empty_profile(cls) -> "TailorGenerationError":
        return cls("MasterProfile está vazio. Faça o parse ou preencha seu perfil primeiro.")

    @classmethod
    def llm_failed(cls, exc: Exception) -> "TailorGenerationError":
        return cls(f"Erro ao chamar LLM para tailoring: {exc}")

    @classmethod
    def invalid_json(cls) -> "TailorGenerationError":
        return cls("O LLM não retornou JSON válido para o TailoredDiff.")

    @classmethod
    def empty_cover_letter(cls) -> "TailorGenerationError":
        return cls("O LLM retornou uma cover letter vazia.")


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


def _verify_added_bullets(
    profile: MasterProfile,
    diff: TailoredDiff,
    allow_added_bullets: bool,
) -> tuple[set[str], list[VerificationWarning]]:
    valid_entry_ids = {entry.id for entry in (*profile.experiences, *profile.academic_experiences, *profile.projects)}
    valid_added_ids: set[str] = set()
    warnings: list[VerificationWarning] = []
    if diff.added_bullets and not allow_added_bullets:
        warnings.append(
            VerificationWarning(
                bullet_id="added_bullets",
                warning_type="unprompted_added_bullet",
                details="Novos bullets criados sem instruções customizadas explícitas do usuário.",
                tailored_text="; ".join(item.text for item in diff.added_bullets),
            )
        )
        return valid_added_ids, warnings
    for added in diff.added_bullets:
        if added.entry_id not in valid_entry_ids:
            warnings.append(
                VerificationWarning(
                    bullet_id=added.id or "added_bullet",
                    warning_type="unknown_bullet_id",
                    details=f"Entry ID '{added.entry_id}' não existe no MasterProfile.",
                    tailored_text=added.text,
                )
            )
        elif added.id:
            valid_added_ids.add(added.id)
    return valid_added_ids, warnings


def verify_tailored_diff(
    profile: MasterProfile,
    diff: TailoredDiff,
    *,
    allow_added_bullets: bool = False,
) -> list[VerificationWarning]:
    """Checagem determinística anti-alucinação e deduplicação global de reescritas."""
    original_bullets = profile.all_experience_bullets()
    valid_added_ids, warnings = _verify_added_bullets(profile, diff, allow_added_bullets)
    seen_unknown: set[str] = set()

    for bullet_id in [*diff.selected_bullet_ids, *diff.bullet_rewrites.keys()]:
        if bullet_id not in original_bullets and bullet_id not in valid_added_ids and bullet_id not in seen_unknown:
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
        orig_nums = extract_normalized_numbers(orig_text)
        new_nums = extract_normalized_numbers(rewrite.text) - orig_nums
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
    custom_instructions: str = "",
    settings: Settings = default_settings,
    on_progress: ProgressCallback | None = None,
) -> tuple[TailoredDiff, list[VerificationWarning]]:
    """Gera um TailoredDiff estruturado via LLM com seleção verbatim por padrão e rubrica híbrida."""

    def _emit(stage: str, status: str, message: str) -> None:
        if on_progress is not None:
            on_progress(stage, status, message)

    _emit("reading_profile", "active", "Loading MasterProfile experiences & skills")
    has_profile_content = bool(profile.experiences or profile.academic_experiences or profile.projects or profile.default_summary)
    if not has_profile_content:
        raise TailorGenerationError.empty_profile()
    total_bullets = len(profile.all_experience_bullets())
    _emit("reading_profile", "done", f"Loaded {total_bullets} bullets across {len(profile.experiences)} roles")

    _emit("analyzing_jd", "active", f"Analyzing job description for {company}")
    lang = detect_jd_language(f"{job_title}\n{description_md}")
    lang_label = "Portuguese (pt-BR)" if lang == "pt" else "English"
    _emit("analyzing_jd", "done", f"Target language: {lang_label}")

    bullet_catalog = [
        {
            "id": exp.id,
            "company": exp.company,
            "role": exp.role,
            "bullets": [{"id": bullet.id, "text": bullet.text, "tags": bullet.tags} for bullet in exp.bullets],
        }
        for exp in profile.experiences
    ]
    academic_catalog = [
        {
            "id": academic.id,
            "institution": academic.company,
            "role": academic.role,
            "bullets": [{"id": bullet.id, "text": bullet.text, "tags": bullet.tags} for bullet in academic.bullets],
        }
        for academic in profile.academic_experiences
    ]
    project_catalog = [
        {
            "id": project.id,
            "name": project.name,
            "role": project.role,
            "tech_stack": project.tech_stack,
            "url": project.url,
            "bullets": [{"id": bullet.id, "text": bullet.text, "tags": bullet.tags} for bullet in project.bullets],
        }
        for project in profile.projects
    ]
    skill_catalog = [{"category": group.category, "skills": group.skills} for group in profile.skill_groups]

    system_prompt = build_tailor_system_prompt(lang, lang_label, include_cover_letter)

    profile_payload = {
        "full_name": profile.identity.full_name,
        "default_summary": profile.default_summary,
        "experiences": bullet_catalog,
        "academic_experiences": academic_catalog,
        "projects": project_catalog,
        "skill_groups": skill_catalog,
        "education": [edu.model_dump(mode="json") for edu in profile.education],
        "languages": [lang_item.model_dump(mode="json") for lang_item in profile.languages],
    }
    profile_section = json.dumps(profile_payload, ensure_ascii=False, separators=(",", ":"))[:_MAX_PROFILE_CATALOG_CHARS]

    clean_instructions = custom_instructions.strip()
    instructions_block = f"\n\n=== USER CUSTOM INSTRUCTIONS ===\n{clean_instructions}" if clean_instructions else ""
    user_prompt = (
        f"=== TARGET JOB ===\nTitle: {job_title}\nCompany: {company}\nDescription:\n{description_md[:4500]}\n\n"
        f"=== CANDIDATE PROFILE ===\n{profile_section}{instructions_block}"
    )

    _emit("matching_sections", "active", "Evaluating JD rubric & selecting profile evidence")
    try:
        content = post_chat_completion(
            base_url=settings.llm_base_url,
            api_key=settings.llm_api_key,
            payload={
                "model": settings.llm_model_name,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": 0.2,
                "max_tokens": 3000,
            },
            timeout=max(settings.llm_timeout, 60),
        )
    except Exception as exc:
        raise TailorGenerationError.llm_failed(exc) from exc

    parsed = extract_json_payload(content)
    if not parsed:
        raise TailorGenerationError.invalid_json()

    diff = TailoredDiff.model_validate(parsed)
    diff.language = lang
    aligned_count = len(diff.jd_rubric.skill_alignments) if diff.jd_rubric else 0
    _emit("matching_sections", "done", f"Selected {len(diff.selected_bullet_ids)} bullets & {aligned_count} skill alignments")

    _emit("rewriting_diff", "active", "Verifying metrics & anti-hallucination constraints")
    _normalize_rewrites(profile, diff)
    normalize_diff_tech_terms(diff)
    normalize_pt_first_person_bullets(diff)
    reconcile_selected_skills(profile, diff)
    warnings = verify_tailored_diff(profile, diff, allow_added_bullets=bool(clean_instructions))
    diff.ats_breakdown = compute_ats_breakdown(
        profile=profile,
        diff=diff,
        job_title=job_title,
        description_md=description_md,
        page_count=1,
        warnings=warnings,
    )
    _emit("rewriting_diff", "done", f"{len(diff.bullet_rewrites)} rewrites, {len(warnings)} warnings")
    return diff, warnings
