"""Domain-aware skill reconciliation and bidirectional alias deduplication for TailoredDiff."""

import re

from app.models.profile import MasterProfile, SkillGroup
from app.tailor.text_utils import normalize_text, term_in_text

_SKILL_EVIDENCE_ALIASES: dict[str, tuple[str, ...]] = {
    "aws": ("s3", "aws s3", "ec2", "lambda", "aws"),
    "gcp": ("google cloud", "vertex ai", "gcp"),
    "ci/cd": ("gitlab ci", "jenkins", "github actions", "ci/cd"),
    "rest apis": ("rest", "restful", "apis rest", "rest apis"),
}

_EQUIVALENT_GROUPS: tuple[tuple[str, ...], ...] = (
    ("gcp", "google cloud", "google cloud platform"),
    ("aws", "aws s3", "s3", "amazon web services"),
    ("vertex ai", "google cloud vertex ai", "google cloud vertex ai (gemini)", "gemini"),
    ("agile", "metodologias ageis", "agile / scrum"),
    ("microservices", "microsservicos", "microservicos"),
    ("rest apis", "apis rest", "api rest", "restful"),
    ("clean architecture", "arquitetura limpa", "arquitetura de software"),
    ("parallel testing", "testes paralelos", "execucao paralela"),
    ("semantic search", "busca semantica"),
)

_PT_SKILL_TRANSLATIONS: dict[str, str] = {
    "microservices": "Microsserviços",
    "agile": "Metodologias Ágeis",
    "clean architecture": "Arquitetura Limpa",
    "parallel testing": "Testes Paralelos",
    "semantic search": "Busca Semântica",
}

_DOMAIN_GROUP_TOKENS: dict[str, tuple[str, ...]] = {
    "ai": ("ia", "ai", "llm", "llms", "inteligencia", "artificial", "agentes"),
    "backend": ("backend", "linguagens", "languages"),
    "cloud_data": ("cloud", "dados", "data", "devops"),
    "testing": ("qualidade", "testes", "testing", "praticas", "engenharia", "methodologies", "metodos"),
    "frontend": ("frontend", "front", "interface", "ui"),
}

_SKILL_DOMAIN: dict[str, str] = {
    "langgraph": "ai",
    "langchain": "ai",
    "vertex ai": "ai",
    "gemini": "ai",
    "pgvector": "ai",
    "rag": "ai",
    "llms": "ai",
    "text-to-sql": "ai",
    "prompt engineering": "ai",
    "python": "backend",
    "fastapi": "backend",
    "django": "backend",
    "pydantic": "backend",
    "sql": "backend",
    "postgresql": "backend",
    "mysql": "backend",
    "celery": "backend",
    "rabbitmq": "backend",
    "redis": "backend",
    "rest apis": "backend",
    "apis rest": "backend",
    "oauth2": "backend",
    "aws": "cloud_data",
    "gcp": "cloud_data",
    "docker": "cloud_data",
    "databricks": "cloud_data",
    "pyspark": "cloud_data",
    "delta lake": "cloud_data",
    "pandas": "cloud_data",
    "linux": "cloud_data",
    "git": "cloud_data",
    "github actions": "cloud_data",
    "gitlab ci": "cloud_data",
    "jenkins": "cloud_data",
    "ci/cd": "cloud_data",
    "multi-stage builds": "cloud_data",
    "pytest": "testing",
    "vitest": "testing",
    "playwright": "testing",
    "selenium": "testing",
    "parallel testing": "testing",
    "clean architecture": "testing",
    "microservices": "testing",
    "agile": "testing",
    "scrum": "testing",
    "react 19": "frontend",
    "react": "frontend",
    "vue 3": "frontend",
    "vue 3 composition api": "frontend",
    "typescript": "frontend",
    "javascript": "frontend",
    "tanstack query": "frontend",
    "zod": "frontend",
    "tailwind css": "frontend",
    "vite": "frontend",
    "chart.js": "frontend",
}

_CATEGORY_DOMAIN_FALLBACK: tuple[tuple[str, str], ...] = (
    ("frontend", "frontend"),
    ("backend", "backend"),
    ("ai", "ai"),
    ("cloud", "cloud_data"),
    ("data", "cloud_data"),
    ("devops", "cloud_data"),
    ("test", "testing"),
    ("method", "testing"),
)


def _localize_skill_name(skill: str, language: str) -> str:
    if language != "pt":
        return skill
    return _PT_SKILL_TRANSLATIONS.get(normalize_text(skill), skill)


def _is_already_covered(skill: str, existing_norm: set[str], existing_blob: str) -> bool:
    norm_skill = normalize_text(skill)
    if not norm_skill or norm_skill in existing_norm or term_in_text(skill, existing_blob):
        return True
    return any(norm_skill in group and any(term_in_text(alias, existing_blob) for alias in group) for group in _EQUIVALENT_GROUPS)


def _is_skill_evidenced(skill: str, combined_norm: str) -> bool:
    norm_skill = normalize_text(skill)
    if not norm_skill:
        return False
    if term_in_text(skill, combined_norm):
        return True
    return any(term_in_text(alias, combined_norm) for alias in _SKILL_EVIDENCE_ALIASES.get(norm_skill, ()))


def _category_tokens(category: str) -> set[str]:
    return {tok for tok in re.findall(r"[a-z0-9]+", normalize_text(category)) if len(tok) >= 2}


def _resolve_skill_domain(skill: str, source_category: str) -> str:
    domain = _SKILL_DOMAIN.get(normalize_text(skill))
    if domain:
        return domain
    norm_cat = normalize_text(source_category)
    for keyword, mapped_domain in _CATEGORY_DOMAIN_FALLBACK:
        if keyword in norm_cat:
            return mapped_domain
    return "testing"


def _find_or_create_domain_group(groups: list[SkillGroup], domain: str, language: str) -> SkillGroup:
    target_tokens = set(_DOMAIN_GROUP_TOKENS.get(domain, ()))
    best_group: SkillGroup | None = None
    best_overlap = 0
    for group in groups:
        overlap = len(target_tokens & _category_tokens(group.category))
        if overlap > best_overlap:
            best_overlap = overlap
            best_group = group
    if best_group is not None:
        return best_group
    if domain == "frontend":
        label = "Desenvolvimento Frontend" if language == "pt" else "Frontend Development"
        new_group = SkillGroup(category=label, skills=[])
        groups.append(new_group)
        return new_group
    return groups[-1]


def _collect_evidence(profile: MasterProfile, effective_map: dict[str, str]) -> tuple[str, list[str]]:
    selected_ids = set(effective_map.keys())
    evidence_parts = list(effective_map.values())
    candidate_tags: list[str] = []
    for entry in (*profile.experiences, *profile.academic_experiences):
        for bullet in entry.bullets:
            if bullet.id in selected_ids:
                candidate_tags.extend(bullet.tags)
    for project in profile.projects:
        if any(bullet.id in selected_ids for bullet in project.bullets):
            candidate_tags.extend(project.tech_stack)
            for bullet in project.bullets:
                if bullet.id in selected_ids:
                    candidate_tags.extend(bullet.tags)
    return normalize_text(" ".join([*evidence_parts, *candidate_tags])), candidate_tags


def reconcile_selected_skills(
    profile: MasterProfile,
    selected_skill_groups: list[SkillGroup],
    effective_bullets: dict[str, str],
    language: str,
) -> None:
    """Mirrors evidenced MasterProfile skills into domain-matched groups without duplicates or generic bucket dumps."""
    if not selected_skill_groups:
        return

    combined_norm, candidate_tags = _collect_evidence(profile, effective_bullets)
    existing_skills = [skill for group in selected_skill_groups for skill in group.skills]
    existing_norm = {normalize_text(skill) for skill in existing_skills}
    existing_blob = normalize_text(" | ".join(existing_skills))

    def _add_skill(raw_skill: str, source_category: str) -> None:
        nonlocal existing_blob
        localized = _localize_skill_name(raw_skill, language)
        if _is_already_covered(localized, existing_norm, existing_blob):
            return
        domain = _resolve_skill_domain(localized, source_category)
        target_group = _find_or_create_domain_group(selected_skill_groups, domain, language)
        target_group.skills.append(localized)
        norm_skill = normalize_text(localized)
        existing_norm.add(norm_skill)
        existing_blob = f"{existing_blob} | {norm_skill}"

    for source_group in profile.skill_groups:
        for skill in source_group.skills:
            if not _is_already_covered(skill, existing_norm, existing_blob) and _is_skill_evidenced(skill, combined_norm):
                _add_skill(skill, source_group.category)

    effective_body_norm = normalize_text(" ".join(effective_bullets.values()))
    for raw_tag in candidate_tags:
        clean_tag = raw_tag.strip()
        norm_tag = normalize_text(clean_tag)
        if norm_tag in _SKILL_DOMAIN and term_in_text(clean_tag, effective_body_norm):
            _add_skill(clean_tag, "")
