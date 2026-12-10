"""Standalone LLM cover letter generator supporting standard and <=400-char short modes."""

import json
import re
from typing import Literal

from pydantic import BaseModel

from app.core.config import Settings, settings as default_settings
from app.llm.client import extract_json_payload, post_chat_completion
from app.models.profile import MasterProfile
from app.shared.language import detect_jd_language
from app.tailor.models import TailoredDiff
from app.tailor.service import TailorGenerationError

CoverLetterMode = Literal["standard", "short", "email"]


class EmailDraftResult(BaseModel):
    """Structured subject + body output for an application email draft."""

    subject: str
    body: str


SHORT_COVER_LETTER_MAX_CHARS = 400
_MAX_PROFILE_CHARS = 8_000

_THINK_BLOCK_RE = re.compile(r"<think>.*?</think>", flags=re.DOTALL)
_CODE_FENCE_START_RE = re.compile(r"^```[a-zA-Z0-9_-]*\s*")
_CODE_FENCE_END_RE = re.compile(r"\s*```$")

COVER_LETTER_POSITIVE_FRAMING_RULES = (
    "POSITIVE FRAMING & ANTI-CAVEAT RULES (CRITICAL): "
    "1. NEVER apologize for, disclaim, or draw attention to missing skills, frameworks, or tools. "
    "STRICTLY FORBIDDEN constructions: 'Embora minha experiência...', 'Apesar de não ter experiência em...', "
    "'Ainda que não tenha atuado diretamente com...', 'While I don't have direct experience with...', "
    "'Although my background is primarily in...', or any caveat contrasting what the candidate lacks against the JD. "
    "2. ALWAYS highlight ONLY genuine matching skills, transferable technologies actually present in the profile "
    "(e.g., confidently cite TypeScript with React/Vue and concrete delivery impact without mentioning unheld frameworks like Angular). "
    "3. NEVER invent companies, dates, technologies, degrees, or numeric metrics not present in the candidate profile. "
    "4. NEVER use placeholder sign-offs like 'Candidato', '[Seu Nome]', or '[Your Name]'."
)


def _clean_cover_letter_text(raw_text: str) -> str:
    cleaned = _THINK_BLOCK_RE.sub("", raw_text or "").strip()
    cleaned = _CODE_FENCE_START_RE.sub("", cleaned)
    cleaned = _CODE_FENCE_END_RE.sub("", cleaned).strip()
    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in ('"', "'"):
        cleaned = cleaned[1:-1].strip()
    return cleaned


def truncate_cover_letter(text: str, max_chars: int = SHORT_COVER_LETTER_MAX_CHARS) -> str:
    """Enforces a strict character ceiling on short cover letters without cutting mid-word."""
    normalized = " ".join((text or "").split())
    if len(normalized) <= max_chars:
        return normalized
    window = normalized[:max_chars]
    sentence_end = max(window.rfind("."), window.rfind("!"), window.rfind("?"))
    if sentence_end >= int(max_chars * 0.6):
        return window[: sentence_end + 1].strip()
    cutoff = normalized[: max_chars - 1].rsplit(" ", 1)[0].rstrip(",;:-")
    return f"{cutoff}…" if cutoff else normalized[:max_chars]


def _build_cover_letter_system_prompt(
    *,
    lang_label: str,
    mode: CoverLetterMode,
    max_chars: int | None,
    candidate_name: str,
) -> str:
    sign_off_rule = (
        f"Sign off naturally using the candidate's exact full name: '{candidate_name}'."
        if candidate_name
        else "Close professionally without inventing a name or writing 'Candidato' / '[Your Name]'."
    )
    if mode == "short":
        limit = max_chars or SHORT_COVER_LETTER_MAX_CHARS
        target_min = max(120, int(limit * 0.7))
        target_max = max(target_min + 20, limit - 20)
        return (
            "You are a senior career strategist writing an ultra-concise job application note (e.g., LinkedIn Easy Apply).\n"
            f"Target output language: {lang_label}.\n"
            "STRICT RULES:\n"
            "1. Output ONLY the plain application message ready to paste (no markdown headers, no quotes, no preamble).\n"
            f"2. HARD LIMIT: MAXIMUM {limit} CHARACTERS total (aim for {target_min}-{target_max} characters). "
            "Write 1 tight, high-impact paragraph (2-3 crisp sentences). Skip formal letter headers and long sign-offs that waste characters.\n"
            "3. Reference the exact role title and company, highlight the 2-3 strongest matching skills and 1 real quantified outcome from the profile, "
            "and close with confident enthusiasm.\n"
            f"4. {COVER_LETTER_POSITIVE_FRAMING_RULES}\n"
            "5. If USER CUSTOM INSTRUCTIONS are provided, follow them strictly within the character limit."
        )

    return (
        "You are a senior career strategist writing a sharp, authentic cover letter.\n"
        f"Target output language: {lang_label}.\n"
        "STRICT RULES:\n"
        "1. Output ONLY the plain cover letter text ready to send (no markdown fences, no quotes, no preamble).\n"
        "2. Write 3 concise, high-impact paragraphs tailored to the exact role and company, grounded in real achievements and technologies from the profile.\n"
        f"3. {sign_off_rule}\n"
        f"4. {COVER_LETTER_POSITIVE_FRAMING_RULES}\n"
        "5. If USER CUSTOM INSTRUCTIONS are provided, follow them strictly while keeping all facts grounded in the profile."
    )


def _build_candidate_context(profile: MasterProfile, tailored_diff: TailoredDiff | None) -> str:
    original_bullets = profile.all_experience_bullets()
    if tailored_diff is not None and (tailored_diff.tailored_summary or tailored_diff.selected_bullet_ids):
        effective_bullets = tailored_diff.effective_bullets(original_bullets)
        skill_groups = tailored_diff.selected_skill_groups or profile.skill_groups
        payload = {
            "full_name": profile.identity.full_name,
            "headline": tailored_diff.headline or profile.identity.headline,
            "summary": tailored_diff.tailored_summary or profile.default_summary,
            "skills": [skill for group in skill_groups for skill in group.skills],
            "selected_highlights": list(effective_bullets.values())[:10],
        }
    else:
        payload = {
            "full_name": profile.identity.full_name,
            "headline": profile.identity.headline,
            "summary": profile.default_summary,
            "skills": [skill for group in profile.skill_groups for skill in group.skills],
            "highlights": list(original_bullets.values())[:10],
        }
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))[:_MAX_PROFILE_CHARS]


def generate_cover_letter(
    *,
    profile: MasterProfile,
    job_title: str,
    company: str,
    description_md: str,
    mode: CoverLetterMode = "standard",
    max_chars: int | None = None,
    custom_instructions: str = "",
    tailored_diff: TailoredDiff | None = None,
    settings: Settings = default_settings,
) -> str:
    """Generates an independent standard or <=400-char short cover letter via LLM."""
    has_profile_content = bool(profile.experiences or profile.academic_experiences or profile.projects or profile.default_summary)
    if not has_profile_content:
        raise TailorGenerationError.empty_profile()

    lang = (
        tailored_diff.language
        if tailored_diff and tailored_diff.language in ("pt", "en")
        else detect_jd_language(f"{job_title}\n{description_md}")
    )
    lang_label = "Portuguese (pt-BR)" if lang == "pt" else "English"
    effective_limit = max_chars or (SHORT_COVER_LETTER_MAX_CHARS if mode == "short" else None)

    system_prompt = _build_cover_letter_system_prompt(
        lang_label=lang_label,
        mode=mode,
        max_chars=effective_limit,
        candidate_name=profile.identity.full_name.strip(),
    )
    candidate_context = _build_candidate_context(profile, tailored_diff)
    clean_instructions = custom_instructions.strip()
    instructions_block = f"\n\n=== USER CUSTOM INSTRUCTIONS ===\n{clean_instructions}" if clean_instructions else ""
    user_prompt = (
        f"=== TARGET JOB ===\nTitle: {job_title}\nCompany: {company}\nDescription:\n{description_md[:3500]}\n\n"
        f"=== CANDIDATE PROFILE ===\n{candidate_context}{instructions_block}"
    )

    try:
        raw_content = post_chat_completion(
            base_url=settings.llm_base_url,
            api_key=settings.llm_api_key,
            payload={
                "model": settings.llm_model_name,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": 0.3,
                "max_tokens": 350 if mode == "short" else 900,
            },
            timeout=max(settings.llm_timeout, 60),
        )
    except Exception as exc:
        raise TailorGenerationError.llm_failed(exc) from exc

    cleaned = _clean_cover_letter_text(raw_content)
    if not cleaned:
        raise TailorGenerationError.empty_cover_letter()

    if effective_limit is not None and len(cleaned) > effective_limit:
        return truncate_cover_letter(cleaned, effective_limit)
    return cleaned


def _build_email_signature_context(profile: MasterProfile) -> dict[str, str]:
    identity = profile.identity
    return {
        "full_name": identity.full_name.strip(),
        "email": identity.email.strip(),
        "phone": identity.phone.strip(),
        "linkedin_url": identity.linkedin_url.strip(),
        "github_url": identity.github_url.strip(),
        "portfolio_url": identity.portfolio_url.strip(),
    }


def generate_email_draft(
    *,
    profile: MasterProfile,
    job_title: str,
    company: str,
    description_md: str,
    custom_instructions: str = "",
    tailored_diff: TailoredDiff | None = None,
    settings: Settings = default_settings,
) -> EmailDraftResult:
    """Generates a standalone application email draft (subject + body) via LLM."""
    has_profile_content = bool(profile.experiences or profile.academic_experiences or profile.projects or profile.default_summary)
    if not has_profile_content:
        raise TailorGenerationError.empty_profile()

    lang = (
        tailored_diff.language
        if tailored_diff and tailored_diff.language in ("pt", "en")
        else detect_jd_language(f"{job_title}\n{description_md}")
    )
    lang_label = "Portuguese (pt-BR)" if lang == "pt" else "English"
    signature_info = _build_email_signature_context(profile)
    candidate_name = signature_info["full_name"]

    system_prompt = (
        "You are a senior career strategist writing a crisp, ready-to-send job application email.\n"
        f"Target output language: {lang_label}.\n"
        "STRICT RULES:\n"
        '1. Respond ONLY with a valid JSON object: {"subject": "...", "body": "..."}.\n'
        "2. Subject line: concise (<= 80 characters), natural, no spammy buzzwords, referencing the exact role title"
        + (f" and '{candidate_name}'." if candidate_name else ".")
        + "\n3. Body: open with a natural email greeting to the hiring team, write 2-3 scannable, high-impact paragraphs grounded "
        "in real achievements and technologies from the candidate profile, briefly mention that the tailored resume is attached, "
        "and close with a clean email signature using ONLY the real non-empty contact details provided in CANDIDATE CONTACT (never invent placeholders).\n"
        f"4. {COVER_LETTER_POSITIVE_FRAMING_RULES}\n"
        "5. If USER CUSTOM INSTRUCTIONS are provided, follow them strictly while keeping all facts grounded in the profile."
    )
    candidate_context = _build_candidate_context(profile, tailored_diff)
    contact_json = json.dumps({key: val for key, val in signature_info.items() if val}, ensure_ascii=False)
    clean_instructions = custom_instructions.strip()
    instructions_block = f"\n\n=== USER CUSTOM INSTRUCTIONS ===\n{clean_instructions}" if clean_instructions else ""
    user_prompt = (
        f"=== TARGET JOB ===\nTitle: {job_title}\nCompany: {company}\nDescription:\n{description_md[:3500]}\n\n"
        f"=== CANDIDATE PROFILE ===\n{candidate_context}\n\n"
        f"=== CANDIDATE CONTACT ===\n{contact_json}{instructions_block}"
    )

    try:
        raw_content = post_chat_completion(
            base_url=settings.llm_base_url,
            api_key=settings.llm_api_key,
            payload={
                "model": settings.llm_model_name,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": 0.3,
                "max_tokens": 900,
                "response_format": {"type": "json_object"},
            },
            timeout=max(settings.llm_timeout, 60),
        )
    except Exception as exc:
        raise TailorGenerationError.llm_failed(exc) from exc

    parsed = extract_json_payload(raw_content)
    subject = _clean_cover_letter_text(str(parsed.get("subject") or ""))[:255]
    body = _clean_cover_letter_text(str(parsed.get("body") or ""))
    if not subject or not body:
        raise TailorGenerationError.empty_cover_letter()
    return EmailDraftResult(subject=subject, body=body)
