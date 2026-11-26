"""LLM service for drafting concise, honest recruiter LinkedIn outreach DMs."""

import re

import requests

from app.core.config import Settings, settings as default_settings
from app.matchers.llm_matcher import _montar_headers_llm
from app.tailor.models import MasterProfile, load_master_profile
from app.tailor.service import detect_jd_language

_THINK_BLOCK_RE = re.compile(r"<think>.*?</think>", flags=re.DOTALL)
_CODE_FENCE_START_RE = re.compile(r"^```[a-zA-Z0-9_-]*\s*")
_CODE_FENCE_END_RE = re.compile(r"\s*```$")


class OutreachGenerationError(RuntimeError):
    """Structured fail-closed error raised when outreach DM generation cannot complete."""

    def __init__(self, message: str, *, status_code: int = 502, code: str = "llm_error") -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code

    @classmethod
    def empty_profile(cls) -> "OutreachGenerationError":
        return cls(
            "MasterProfile está vazio. Preencha ou importe seu perfil antes de gerar uma DM.",
            status_code=400,
            code="empty_profile",
        )

    @classmethod
    def llm_unavailable(cls, exc: Exception) -> "OutreachGenerationError":
        return cls(
            f"Erro ao chamar o serviço LLM para gerar a DM de outreach: {exc}",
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


def _clean_llm_dm_text(raw_text: str) -> str:
    cleaned = _THINK_BLOCK_RE.sub("", raw_text or "").strip()
    cleaned = _CODE_FENCE_START_RE.sub("", cleaned)
    cleaned = _CODE_FENCE_END_RE.sub("", cleaned).strip()
    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in ('"', "'"):
        cleaned = cleaned[1:-1].strip()
    return cleaned


def _has_profile_content(profile: MasterProfile) -> bool:
    return bool(profile.experiences or profile.default_summary.strip() or profile.skill_groups)


def generate_outreach_dm(
    job_title: str,
    company: str,
    description_md: str,
    *,
    recruiter_linkedin_url: str = "",
    profile: MasterProfile | None = None,
    settings: Settings = default_settings,
) -> str:
    """Draft a concise, role-tailored LinkedIn DM grounded strictly in MasterProfile."""
    resolved_profile = profile if profile is not None else load_master_profile()
    if not _has_profile_content(resolved_profile):
        raise OutreachGenerationError.empty_profile()

    lang = detect_jd_language(f"{job_title}\n{description_md}")
    lang_label = "Portuguese (pt-BR)" if lang == "pt" else "English"
    profile_summary = resolved_profile.to_llm_summary_text()
    candidate_name = resolved_profile.identity.full_name.strip()

    system_prompt = (
        "You are an honest career outreach assistant drafting a short, natural LinkedIn DM to a recruiter.\n"
        f"Target language: {lang_label}.\n"
        "STRICT RULES:\n"
        "1. Output ONLY the plain message text ready to send on LinkedIn (no markdown code blocks, no subject line, no preamble).\n"
        "2. Keep it concise: 3-5 sentences (around 300-550 characters), warm, direct, and professional.\n"
        "3. Reference the exact role title and company, and highlight 2-3 directly relevant skills or real achievements from the candidate profile.\n"
        "4. NEVER invent experience, companies, titles, degrees, or numeric metrics that are not present in the candidate profile.\n"
        "5. Avoid generic buzzwords or bracketed placeholders like [Skill] or [Your Name]."
    )

    recruiter_line = f"Recruiter LinkedIn URL: {recruiter_linkedin_url}\n" if recruiter_linkedin_url.strip() else ""
    candidate_line = f"Candidate Name: {candidate_name}\n" if candidate_name else ""
    user_prompt = (
        f"=== TARGET ROLE ===\n"
        f"Title: {job_title}\n"
        f"Company: {company}\n"
        f"{recruiter_line}"
        f"Description:\n{description_md[:3500]}\n\n"
        f"=== CANDIDATE PROFILE ===\n"
        f"{candidate_line}"
        f"{profile_summary}"
    )

    url = f"{settings.llm_base_url.rstrip('/')}/chat/completions"
    try:
        response = requests.post(
            url,
            headers=_montar_headers_llm(settings.llm_api_key),
            json={
                "model": settings.llm_model_name,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": 0.4,
            },
            timeout=max(settings.llm_timeout, 60),
        )
        response.raise_for_status()
        payload = response.json()
        raw_content = str(payload["choices"][0]["message"]["content"])
    except Exception as exc:
        raise OutreachGenerationError.llm_unavailable(exc) from exc

    cleaned_dm = _clean_llm_dm_text(raw_content)
    if not cleaned_dm:
        raise OutreachGenerationError.empty_response()
    return cleaned_dm
