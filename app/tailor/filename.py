"""Deterministic, ATS-friendly download filename builder for tailored resumes."""

import re
import unicodedata

_NON_ALNUM_RE = re.compile(r"[^A-Za-z0-9]+")
_MAX_SEGMENT_CHARS = 40


def _slugify_segment(raw_value: str) -> str:
    """Normalizes a name or company into an ASCII hyphen-separated filename segment."""
    normalized = unicodedata.normalize("NFKD", (raw_value or "").strip())
    ascii_text = normalized.encode("ascii", "ignore").decode("ascii")
    cleaned = _NON_ALNUM_RE.sub("-", ascii_text).strip("-")
    if len(cleaned) <= _MAX_SEGMENT_CHARS:
        return cleaned
    trimmed = cleaned[:_MAX_SEGMENT_CHARS].rstrip("-")
    if "-" in trimmed:
        return trimmed.rsplit("-", 1)[0] or trimmed
    return trimmed


def build_resume_download_filename(full_name: str, company: str, job_id: int) -> str:
    """Builds `<Candidate-Name>-CV-<Company>.pdf` with safe fallbacks when fields are blank."""
    name_slug = _slugify_segment(full_name)
    company_slug = _slugify_segment(company)
    parts: list[str] = []
    if name_slug:
        parts.append(name_slug)
    parts.append("CV")
    parts.append(company_slug or f"Job-{job_id}")
    return f"{'-'.join(parts)}.pdf"
