"""Pure LinkedIn profile URL parsing and connection-note length helpers."""

import re
from urllib.parse import unquote, urlparse

CONNECTION_NOTE_MAX_CHARS = 300

_HEX_SUFFIX_RE = re.compile(r"^[0-9a-f]{6,}$", flags=re.IGNORECASE)
_ALPHA_TOKEN_RE = re.compile(r"^[^\W\d_]{2,}$", flags=re.UNICODE)
_IGNORED_SLUG_TOKENS = frozenset(
    {
        "in",
        "br",
        "pt",
        "en",
        "hr",
        "rh",
        "ta",
        "tech",
        "recruiter",
        "recruiting",
        "recruitment",
        "talent",
        "people",
        "hiring",
        "acquisition",
        "official",
        "linkedin",
        "dev",
    }
)


def is_valid_recruiter_linkedin_url(url: str) -> bool:
    """Return True when `url` is an HTTP(S) LinkedIn `/in/<slug>` profile URL."""
    cleaned = (url or "").strip()
    if not cleaned:
        return False
    parsed = urlparse(cleaned)
    host = (parsed.hostname or "").lower()
    is_linkedin_host = host == "linkedin.com" or host.endswith(".linkedin.com")
    segments = [seg for seg in parsed.path.split("/") if seg]
    has_profile_slug = len(segments) >= 2 and segments[0].lower() == "in" and bool(segments[1].strip())
    return parsed.scheme in ("http", "https") and is_linkedin_host and has_profile_slug


def extract_recruiter_name_from_url(url: str) -> str | None:
    """Extract a likely capitalized first name from a LinkedIn `/in/<slug>` profile URL."""
    parsed = urlparse((url or "").strip())
    segments = [seg for seg in parsed.path.split("/") if seg]
    if len(segments) < 2 or segments[0].lower() != "in":
        return None

    slug = unquote(segments[1]).strip()
    tokens = [tok for tok in re.split(r"[-_.]+", slug) if tok]
    for token in tokens:
        lower = token.lower()
        if lower in _IGNORED_SLUG_TOKENS or any(char.isdigit() for char in token):
            continue
        if _HEX_SUFFIX_RE.match(token) and len(tokens) > 1 and token == tokens[-1]:
            continue
        if _ALPHA_TOKEN_RE.match(token):
            return token[0].upper() + token[1:].lower()
    return None


def truncate_connection_note(text: str, max_chars: int = CONNECTION_NOTE_MAX_CHARS) -> str:
    """Guarantee a connection note fits strictly within `max_chars` on a clean boundary."""
    normalized = " ".join(text.split())
    if len(normalized) <= max_chars:
        return normalized

    window = normalized[:max_chars]
    min_sentence_cut = int(max_chars * 0.6)
    for punct in (".", "!", "?"):
        idx = window.rfind(punct)
        if idx >= min_sentence_cut:
            return window[: idx + 1].strip()

    cut = normalized[: max_chars - 1].rsplit(" ", 1)[0].rstrip(" ,;:-")
    return f"{cut}…" if cut else normalized[:max_chars]
