"""Deterministic post-processing for TailoredDiff: tech terms, numeric normalization, and skill reconciliation."""

import re

from app.models.profile import MasterProfile
from app.tailor.models import TailoredDiff
from app.tailor.skill_reconciler import reconcile_selected_skills as _reconcile_skill_groups

_NUMBER_TOKEN_RE = re.compile(r"\b\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?%?\b|\b\d+(?:[.,]\d+)?%?\b")
_THOUSANDS_GROUP_RE = re.compile(r"^(\d{1,3}(?:[.,]\d{3})+)(%?)$")

_TECH_TERM_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bFast\s+API\b", re.IGNORECASE), "FastAPI"),
    (re.compile(r"\bLang\s+Chain\b", re.IGNORECASE), "LangChain"),
    (re.compile(r"\bLang\s+Graph\b", re.IGNORECASE), "LangGraph"),
    (re.compile(r"\bPy\s+Spark\b", re.IGNORECASE), "PySpark"),
    (re.compile(r"\bType\s+Script\b", re.IGNORECASE), "TypeScript"),
    (re.compile(r"\bJava\s+Script\b", re.IGNORECASE), "JavaScript"),
    (re.compile(r"\bGit\s+Hub\b", re.IGNORECASE), "GitHub"),
    (re.compile(r"\bGit\s+Lab\b", re.IGNORECASE), "GitLab"),
    (re.compile(r"\bO\s*Auth\s*2\b", re.IGNORECASE), "OAuth2"),
    (re.compile(r"\bpg\s+vector\b", re.IGNORECASE), "pgvector"),
    (re.compile(r"\bREST\s+APIS\b"), "REST APIs"),
    (re.compile(r"\bAPIS\b"), "APIs"),
    (re.compile(r"\bLLMS\b"), "LLMs"),
)


def reconcile_selected_skills(profile: MasterProfile, diff: TailoredDiff) -> None:
    """Ensures technologies evidenced in selected bullets and present in MasterProfile appear in selected_skill_groups."""
    effective_map = diff.effective_bullets(profile.all_experience_bullets())
    _reconcile_skill_groups(profile, diff.selected_skill_groups, effective_map, diff.language)
    for group in diff.selected_skill_groups:
        group.skills = [normalize_tech_terms(skill) for skill in group.skills]


_PT_LEADING_EU_RE = re.compile(r"^Eu\s+", re.IGNORECASE)
_PT_LEADING_WORD_RE = re.compile(r"^([A-Za-zÀ-ÿ]+)(\b.*)$", re.DOTALL)
_PT_THIRD_TO_FIRST_VERBS: dict[str, str] = {
    "analisou": "Analisei",
    "aprimorou": "Aprimorei",
    "arquitetou": "Arquitetei",
    "automatizou": "Automatizei",
    "centralizou": "Centralizei",
    "configurou": "Configurei",
    "construiu": "Construí",
    "contribuiu": "Contribuí",
    "coordenou": "Coordenei",
    "criou": "Criei",
    "desenvolveu": "Desenvolvi",
    "elaborou": "Elaborei",
    "entregou": "Entreguei",
    "estruturou": "Estruturei",
    "executou": "Executei",
    "gerenciou": "Gerenciei",
    "implementou": "Implementei",
    "integrou": "Integrei",
    "liderou": "Liderei",
    "manteve": "Mantive",
    "mentorou": "Mentorei",
    "migrou": "Migrei",
    "modernizou": "Modernizei",
    "orientou": "Orientei",
    "otimizou": "Otimizei",
    "projetou": "Projetei",
    "reduziu": "Reduzi",
    "validou": "Validei",
}


def normalize_tech_terms(text: str) -> str:
    """Fixes split or miscased technical terms (e.g., 'Fast API' -> 'FastAPI', 'LLMS' -> 'LLMs')."""
    if not text:
        return text
    cleaned = text
    for pattern, replacement in _TECH_TERM_PATTERNS:
        cleaned = pattern.sub(replacement, cleaned)
    return cleaned


def normalize_pt_first_person_verb(text: str) -> str:
    """Converts a leading 3rd-person PT past verb (e.g. 'Projetou') into implied 1st-person ('Projetei')."""
    stripped = text.strip()
    if not stripped:
        return text
    stripped = _PT_LEADING_EU_RE.sub("", stripped)
    match = _PT_LEADING_WORD_RE.match(stripped)
    if not match:
        return stripped
    first_word, rest = match.group(1), match.group(2)
    replacement = _PT_THIRD_TO_FIRST_VERBS.get(first_word.lower())
    if replacement:
        return f"{replacement}{rest}"
    if first_word and stripped != text.strip():
        return f"{first_word[0].upper()}{first_word[1:]}{rest}"
    return stripped


def normalize_pt_first_person_bullets(diff: TailoredDiff) -> None:
    """Ensures Portuguese rewritten and added bullets start with implied 1st-person past action verbs."""
    if diff.language != "pt":
        return
    for rewrite in diff.bullet_rewrites.values():
        rewrite.text = normalize_pt_first_person_verb(rewrite.text)
    for added in diff.added_bullets:
        added.text = normalize_pt_first_person_verb(added.text)


def normalize_diff_tech_terms(diff: TailoredDiff) -> None:
    """Applies technical term normalization across headline, summary, rewrites, added bullets, and skills."""
    diff.headline = normalize_tech_terms(diff.headline)
    diff.tailored_summary = normalize_tech_terms(diff.tailored_summary)
    for rewrite in diff.bullet_rewrites.values():
        rewrite.text = normalize_tech_terms(rewrite.text)
    for added in diff.added_bullets:
        added.text = normalize_tech_terms(added.text)
    for group in diff.selected_skill_groups:
        group.skills = [normalize_tech_terms(skill) for skill in group.skills]


def extract_normalized_numbers(text: str) -> set[str]:
    """Extracts numeric tokens normalized across PT/EN thousand and decimal separators."""
    normalized: set[str] = set()
    for raw_token in _NUMBER_TOKEN_RE.findall(text or ""):
        thousands_match = _THOUSANDS_GROUP_RE.match(raw_token)
        if thousands_match:
            digits_only = thousands_match.group(1).replace(",", "").replace(".", "")
            normalized.add(f"{digits_only}{thousands_match.group(2)}")
        else:
            normalized.add(raw_token.replace(",", "."))
    return normalized
