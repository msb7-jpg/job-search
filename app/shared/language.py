"""Deterministic language detection utilities for job descriptions and profiles."""

import re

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


def detect_jd_language(text: str) -> str:
    """Detect deterministically whether text is predominantly Portuguese ('pt') or English ('en')."""
    words = re.findall(r"[a-záéíóúâêôãõç]+", (text or "").lower())
    pt_hits = sum(1 for word in words if word in _PT_STOPWORDS)
    return "pt" if pt_hits >= 3 else "en"
