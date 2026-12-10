"""LLM-backed structured field extractor for manually clipped job postings."""

import re

from pydantic import BaseModel, Field

from app.core.config import Settings, settings as default_settings
from app.llm.client import extract_json_payload, post_chat_completion
from app.models.enums import SeniorityEnum, WorkModelEnum

MAX_CLIP_TEXT_CHARS = 12_000
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")

_WORK_MODEL_ALIASES: dict[str, WorkModelEnum] = {
    "remoto": WorkModelEnum.REMOTO,
    "remote": WorkModelEnum.REMOTO,
    "100% remoto": WorkModelEnum.REMOTO,
    "home office": WorkModelEnum.REMOTO,
    "presencial": WorkModelEnum.PRESENCIAL,
    "on-site": WorkModelEnum.PRESENCIAL,
    "onsite": WorkModelEnum.PRESENCIAL,
    "in-person": WorkModelEnum.PRESENCIAL,
    "híbrido": WorkModelEnum.HIBRIDO,
    "hibrido": WorkModelEnum.HIBRIDO,
    "hybrid": WorkModelEnum.HIBRIDO,
}

_SENIORITY_ALIASES: dict[str, SeniorityEnum] = {
    "estágio": SeniorityEnum.ESTAGIO,
    "estagio": SeniorityEnum.ESTAGIO,
    "intern": SeniorityEnum.ESTAGIO,
    "internship": SeniorityEnum.ESTAGIO,
    "júnior": SeniorityEnum.JUNIOR,
    "junior": SeniorityEnum.JUNIOR,
    "entry": SeniorityEnum.JUNIOR,
    "entry-level": SeniorityEnum.JUNIOR,
    "trainee": SeniorityEnum.JUNIOR,
    "pleno": SeniorityEnum.PLENO,
    "mid": SeniorityEnum.PLENO,
    "mid-level": SeniorityEnum.PLENO,
    "sênior": SeniorityEnum.SENIOR,
    "senior": SeniorityEnum.SENIOR,
    "staff": SeniorityEnum.SENIOR,
    "lead": SeniorityEnum.SENIOR,
    "principal": SeniorityEnum.SENIOR,
}


class ClippedJobExtractionError(RuntimeError):
    """Fail-closed error raised when LLM job-text extraction cannot complete."""

    def __init__(self, message: str, *, status_code: int = 502, code: str = "llm_error") -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code

    @classmethod
    def empty_text(cls) -> "ClippedJobExtractionError":
        return cls("Job description text cannot be empty.", status_code=400, code="empty_text")

    @classmethod
    def llm_unavailable(cls, exc: Exception) -> "ClippedJobExtractionError":
        return cls(
            f"LLM server unavailable while parsing clipped job: {exc}",
            status_code=502,
            code="llm_unavailable",
        )

    @classmethod
    def invalid_response(cls) -> "ClippedJobExtractionError":
        return cls(
            "LLM returned invalid or incomplete JSON while parsing clipped job.",
            status_code=502,
            code="invalid_response",
        )


class ClippedJobFields(BaseModel):
    """Structured job fields extracted from raw pasted or DOM-scraped text."""

    title: str
    company: str = "N/A"
    location: str = "Remote"
    work_model: WorkModelEnum = WorkModelEnum.NAO_ESPECIFICADO
    seniority: SeniorityEnum = SeniorityEnum.NAO_ESPECIFICADO
    description_md: str
    application_email: str = ""
    compensation_summary: str = ""
    required_skills: list[str] = Field(default_factory=list)


def _extract_valid_email(raw_value: object, fallback_text: str) -> str:
    candidate = str(raw_value or "").strip()
    match = _EMAIL_RE.search(candidate)
    if match:
        return match.group(0)
    fallback_match = _EMAIL_RE.search(fallback_text)
    return fallback_match.group(0) if fallback_match else ""


def _parse_skills_list(raw_value: object) -> list[str]:
    if not isinstance(raw_value, list):
        return []
    seen: set[str] = set()
    skills: list[str] = []
    for item in raw_value:
        cleaned = str(item or "").strip()
        lowered = cleaned.lower()
        if cleaned and lowered not in seen:
            seen.add(lowered)
            skills.append(cleaned)
    return skills[:20]


def _parse_work_model(raw_value: object) -> WorkModelEnum:
    cleaned = str(raw_value or "").strip().lower()
    if not cleaned:
        return WorkModelEnum.NAO_ESPECIFICADO
    if cleaned in _WORK_MODEL_ALIASES:
        return _WORK_MODEL_ALIASES[cleaned]
    for alias, enum_value in _WORK_MODEL_ALIASES.items():
        if alias in cleaned:
            return enum_value
    return WorkModelEnum.NAO_ESPECIFICADO


def _parse_seniority(raw_value: object) -> SeniorityEnum:
    cleaned = str(raw_value or "").strip().lower()
    if not cleaned:
        return SeniorityEnum.NAO_ESPECIFICADO
    if cleaned in _SENIORITY_ALIASES:
        return _SENIORITY_ALIASES[cleaned]
    for alias, enum_value in _SENIORITY_ALIASES.items():
        if alias in cleaned:
            return enum_value
    return SeniorityEnum.NAO_ESPECIFICADO


def parse_clipped_job_with_llm(
    raw_text: str,
    url: str = "",
    *,
    settings: Settings = default_settings,
) -> ClippedJobFields:
    """Extract structured job fields from raw text using the configured OpenAI-compatible LLM."""
    normalized_text = (raw_text or "").strip()
    if not normalized_text:
        raise ClippedJobExtractionError.empty_text()

    truncated_text = normalized_text[:MAX_CLIP_TEXT_CHARS]
    system_prompt = (
        "You extract structured metadata from raw job posting text into strict JSON.\n"
        "Preserve all technical requirements, responsibilities, and qualifications faithfully in clean Markdown.\n"
        "Do NOT invent facts not present in the input.\n\n"
        "Respond ONLY with a valid JSON object matching this exact schema:\n"
        "{\n"
        '  "title": "Exact job role title",\n'
        '  "company": "Company name or N/A if unknown",\n'
        '  "location": "City/Country or Remote",\n'
        '  "work_model": "Remoto" | "Presencial" | "Híbrido" | "Não Especificado",\n'
        '  "seniority": "Estágio" | "Júnior" | "Pleno" | "Sênior" | "Não Especificado",\n'
        '  "application_email": "Contact/application email if explicitly present in the text, else empty string",\n'
        '  "compensation_summary": "Concise salary/currency/contract note if mentioned (e.g. USD · 12-month contract), else empty string",\n'
        '  "required_skills": ["Key technical skills explicitly mentioned in the posting"],\n'
        '  "description_md": "Clean Markdown version of the full job description"\n'
        "}"
    )
    user_prompt = f"Source URL: {url.strip() or 'N/A'}\n\n=== RAW JOB TEXT ===\n{truncated_text}"

    payload = {
        "model": settings.llm_model_name,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": 0.1,
    }

    try:
        raw_response = post_chat_completion(
            base_url=settings.llm_base_url,
            api_key=settings.llm_api_key,
            payload=payload,
            timeout=settings.llm_timeout,
        )
    except Exception as exc:
        raise ClippedJobExtractionError.llm_unavailable(exc) from exc

    parsed = extract_json_payload(raw_response)
    title = str(parsed.get("title") or "").strip()
    if not title:
        raise ClippedJobExtractionError.invalid_response()

    company = str(parsed.get("company") or "").strip() or "N/A"
    location = str(parsed.get("location") or "").strip() or "Remote"
    description_md = str(parsed.get("description_md") or "").strip() or normalized_text
    application_email = _extract_valid_email(parsed.get("application_email"), truncated_text)[:255]
    compensation_summary = str(parsed.get("compensation_summary") or "").strip()[:255]
    required_skills = _parse_skills_list(parsed.get("required_skills"))

    return ClippedJobFields(
        title=title,
        company=company,
        location=location,
        work_model=_parse_work_model(parsed.get("work_model")),
        seniority=_parse_seniority(parsed.get("seniority")),
        description_md=description_md,
        application_email=application_email,
        compensation_summary=compensation_summary,
        required_skills=required_skills,
    )
