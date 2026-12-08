"""LLM service for drafting concise, interview-focused recruiter LinkedIn outreach (DM and Connection)."""

import logging
import re
from typing import Literal

from app.core.config import Settings, settings as default_settings
from app.llm.client import post_chat_completion
from app.models.profile import MasterProfile, load_master_profile
from app.outreach.helpers import (
    CONNECTION_NOTE_MAX_CHARS,
    extract_recruiter_name_from_url,
    is_valid_recruiter_linkedin_url,
    truncate_connection_note,
)
from app.shared.language import detect_jd_language

logger = logging.getLogger("job_search")

OutreachMessageType = Literal["dm", "connection"]

_THINK_BLOCK_RE = re.compile(r"<think>.*?</think>", flags=re.DOTALL)
_CODE_FENCE_START_RE = re.compile(r"^```[a-zA-Z0-9_-]*\s*")
_CODE_FENCE_END_RE = re.compile(r"\s*```$")


class OutreachGenerationError(RuntimeError):
    """Structured fail-closed error raised when outreach message generation cannot complete."""

    def __init__(self, message: str, *, status_code: int = 502, code: str = "llm_error") -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code

    @classmethod
    def invalid_recruiter_url(cls) -> "OutreachGenerationError":
        return cls(
            "Informe um link válido de perfil do LinkedIn (ex.: https://www.linkedin.com/in/nome-recrutadora) "
            "para gerar a mensagem personalizada.",
            status_code=400,
            code="invalid_recruiter_url",
        )

    @classmethod
    def empty_profile(cls) -> "OutreachGenerationError":
        return cls(
            "MasterProfile está vazio. Preencha ou importe seu perfil antes de gerar uma mensagem de outreach.",
            status_code=400,
            code="empty_profile",
        )

    @classmethod
    def llm_unavailable(cls, exc: Exception) -> "OutreachGenerationError":
        return cls(
            f"Erro ao chamar o serviço LLM para gerar a mensagem de outreach: {exc}",
            status_code=502,
            code="llm_unavailable",
        )

    @classmethod
    def empty_response(cls) -> "OutreachGenerationError":
        return cls(
            "O serviço LLM retornou uma mensagem vazia para o outreach.",
            status_code=502,
            code="empty_response",
        )


def validate_recruiter_linkedin_url(url: str) -> str:
    """Validate and return a LinkedIn profile URL (`/in/<slug>`), or raise 400."""
    cleaned = (url or "").strip()
    if not is_valid_recruiter_linkedin_url(cleaned):
        raise OutreachGenerationError.invalid_recruiter_url()
    return cleaned


def _clean_llm_dm_text(raw_text: str) -> str:
    cleaned = _THINK_BLOCK_RE.sub("", raw_text or "").strip()
    cleaned = _CODE_FENCE_START_RE.sub("", cleaned)
    cleaned = _CODE_FENCE_END_RE.sub("", cleaned).strip()
    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in ('"', "'"):
        cleaned = cleaned[1:-1].strip()
    return cleaned


def _has_profile_content(profile: MasterProfile) -> bool:
    return bool(profile.experiences or profile.default_summary.strip() or profile.skill_groups)


def _build_system_prompt(
    *,
    lang_label: str,
    message_type: OutreachMessageType,
    recruiter_first_name: str | None,
) -> str:
    greeting_rule = (
        f"Address the recruiter directly by their first name: '{recruiter_first_name}'."
        if recruiter_first_name
        else "Use a natural greeting without inventing a recruiter name."
    )
    if message_type == "connection":
        return (
            "You are a strategic career outreach assistant drafting a LinkedIn Connection Request note to a recruiter.\n"
            "PRIMARY GOAL: Earn a quick 15-minute intro chat / interview by referencing the candidate's application and proving concrete fit.\n"
            f"Target language: {lang_label}.\n"
            "STRICT RULES:\n"
            "1. Output ONLY the plain connection note text ready to paste on LinkedIn (no markdown, no quotes, no preamble).\n"
            f"2. HARD LIMIT: MAXIMUM {CONNECTION_NOTE_MAX_CHARS} CHARACTERS total (aim for 190-270 characters). "
            "Write 1-2 ultra-compact, direct sentences.\n"
            f"3. {greeting_rule}\n"
            "4. Reference applying/interest in the exact role title at the company, 1 concrete skill or real achievement from the profile, "
            "and a low-friction interview CTA (e.g. 'Worth 15 min to chat?' or equivalent in target language).\n"
            "5. NEVER invent experience, companies, titles, degrees, or numeric metrics not present in the candidate profile.\n"
            "6. Avoid generic fluff, corporate buzzwords, or bracketed placeholders like [Skill] or [Name].\n"
            "7. If USER INSTRUCTIONS are provided (e.g., a 2-day follow-up or specific angle), follow them strictly."
        )

    return (
        "You are a strategic career outreach assistant drafting a direct, high-conversion LinkedIn DM to a recruiter.\n"
        "PRIMARY GOAL: Book a quick 15-minute interview/chat by referencing the submitted application and proving direct technical overlap.\n"
        f"Target language: {lang_label}.\n"
        "STRICT RULES:\n"
        "1. Output ONLY the plain message text ready to send (no markdown code blocks, no subject line, no preamble).\n"
        "2. Structure cleanly and concisely (around 350-650 characters):\n"
        f"   - Greeting ({greeting_rule}) + direct mention of just applying for the exact role title at the company.\n"
        "   - Quick context: core stack/experience + ONE concrete, real achievement or project from the candidate profile.\n"
        "   - Direct tie-in to what the company/team is building from the job description + low-friction CTA "
        "(e.g. 'Worth 15 min to chat next week? Either way, thanks for considering the application.').\n"
        "   - Optional brief sign-off with the candidate's name and real LinkedIn/GitHub URLs ONLY if present in CANDIDATE PROFILE.\n"
        "3. If USER INSTRUCTIONS ask for a follow-up (e.g., 2-day bump), write a crisp 1-2 sentence bump offering a quick async write-up.\n"
        "4. NEVER invent experience, companies, titles, degrees, URLs, or numeric metrics not present in the candidate profile.\n"
        "5. Avoid generic buzzwords or bracketed placeholders like [Skill], [Company], or [Your Name]."
    )


def _condense_connection_note(
    draft: str,
    *,
    lang_label: str,
    recruiter_first_name: str | None,
    settings: Settings,
) -> str:
    name_hint = f" Keep addressing '{recruiter_first_name}'." if recruiter_first_name else ""
    try:
        raw_short = post_chat_completion(
            base_url=settings.llm_base_url,
            api_key=settings.llm_api_key,
            payload={
                "model": settings.llm_model_name,
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            f"Shorten this LinkedIn connection note in {lang_label} to strictly under 275 characters. "
                            f"Preserve the interview CTA and concrete proof. Output ONLY the rewritten note.{name_hint}"
                        ),
                    },
                    {"role": "user", "content": draft},
                ],
                "temperature": 0.2,
                "max_tokens": 180,
            },
            timeout=max(settings.llm_timeout, 60),
        )
        shortened = _clean_llm_dm_text(raw_short)
        if shortened:
            return truncate_connection_note(shortened)
    except Exception as exc:
        logger.warning(f"⚠️ [OUTREACH] Connection note condense pass failed, falling back to truncation: {exc}")
    return truncate_connection_note(draft)


def _build_candidate_header(profile: MasterProfile) -> str:
    identity = profile.identity
    lines: list[str] = []
    if identity.full_name.strip():
        lines.append(f"Candidate Name: {identity.full_name.strip()}")
    if identity.linkedin_url.strip():
        lines.append(f"Candidate LinkedIn: {identity.linkedin_url.strip()}")
    if identity.github_url.strip():
        lines.append(f"Candidate GitHub: {identity.github_url.strip()}")
    return ("\n".join(lines) + "\n") if lines else ""


def generate_outreach_dm(
    job_title: str,
    company: str,
    description_md: str,
    *,
    recruiter_linkedin_url: str = "",
    message_type: OutreachMessageType = "dm",
    custom_instructions: str = "",
    profile: MasterProfile | None = None,
    settings: Settings = default_settings,
) -> str:
    """Draft an interview-oriented LinkedIn outreach message (DM or <=300-char Connection note)."""
    validated_url = validate_recruiter_linkedin_url(recruiter_linkedin_url)
    resolved_profile = profile if profile is not None else load_master_profile()
    if not _has_profile_content(resolved_profile):
        raise OutreachGenerationError.empty_profile()

    lang = detect_jd_language(f"{job_title}\n{description_md}")
    lang_label = "Portuguese (pt-BR)" if lang == "pt" else "English"
    recruiter_first_name = extract_recruiter_name_from_url(validated_url)
    profile_summary = resolved_profile.to_llm_summary_text()

    system_prompt = _build_system_prompt(
        lang_label=lang_label,
        message_type=message_type,
        recruiter_first_name=recruiter_first_name,
    )
    name_line = f"Recruiter First Name: {recruiter_first_name}\n" if recruiter_first_name else ""
    instructions_block = f"\n=== USER INSTRUCTIONS ===\n{custom_instructions.strip()}\n" if custom_instructions.strip() else ""
    user_prompt = (
        f"=== TARGET ROLE ===\n"
        f"Title: {job_title}\n"
        f"Company: {company}\n"
        f"Recruiter LinkedIn URL: {validated_url}\n"
        f"{name_line}"
        f"Description:\n{description_md[:3500]}\n"
        f"{instructions_block}\n"
        f"=== CANDIDATE PROFILE ===\n"
        f"{_build_candidate_header(resolved_profile)}"
        f"{profile_summary}"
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
                "temperature": 0.4,
                "max_tokens": 220 if message_type == "connection" else 420,
            },
            timeout=max(settings.llm_timeout, 60),
        )
    except Exception as exc:
        raise OutreachGenerationError.llm_unavailable(exc) from exc

    cleaned = _clean_llm_dm_text(raw_content)
    if not cleaned:
        raise OutreachGenerationError.empty_response()

    if message_type == "connection" and len(cleaned) > CONNECTION_NOTE_MAX_CHARS:
        cleaned = _condense_connection_note(
            cleaned,
            lang_label=lang_label,
            recruiter_first_name=recruiter_first_name,
            settings=settings,
        )
    return cleaned
