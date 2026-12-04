"""Deterministic PT/EN localization helpers for static resume fields."""

import re

from app.models.profile import EducationEntry, LanguageEntry

_EN_TO_PT_DATES: tuple[tuple[str, str], ...] = (
    ("January", "Janeiro"),
    ("February", "Fevereiro"),
    ("March", "Março"),
    ("April", "Abril"),
    ("May", "Maio"),
    ("June", "Junho"),
    ("July", "Julho"),
    ("August", "Agosto"),
    ("September", "Setembro"),
    ("October", "Outubro"),
    ("November", "Novembro"),
    ("December", "Dezembro"),
    ("Feb", "Fev"),
    ("Apr", "Abr"),
    ("Aug", "Ago"),
    ("Sep", "Set"),
    ("Sept", "Set"),
    ("Oct", "Out"),
    ("Dec", "Dez"),
    ("Present", "Presente"),
    ("Current", "Atual"),
)

_PT_TO_EN_DATES: tuple[tuple[str, str], ...] = (
    ("Janeiro", "January"),
    ("Fevereiro", "February"),
    ("Março", "March"),
    ("Abril", "April"),
    ("Maio", "May"),
    ("Junho", "June"),
    ("Julho", "July"),
    ("Agosto", "August"),
    ("Setembro", "September"),
    ("Outubro", "October"),
    ("Novembro", "November"),
    ("Dezembro", "December"),
    ("Fev", "Feb"),
    ("Abr", "Apr"),
    ("Mai", "May"),
    ("Ago", "Aug"),
    ("Set", "Sep"),
    ("Out", "Oct"),
    ("Dez", "Dec"),
    ("Presente", "Present"),
    ("Atual", "Present"),
)

_EN_TO_PT_LOCATIONS: tuple[tuple[str, str], ...] = (
    ("United States", "Estados Unidos"),
    ("Brazil", "Brasil"),
    ("On-Site", "Presencial"),
    ("On-site", "Presencial"),
    ("Onsite", "Presencial"),
    ("Hybrid", "Híbrido"),
    ("Remote", "Remoto"),
)

_PT_TO_EN_LOCATIONS: tuple[tuple[str, str], ...] = (
    ("Estados Unidos", "United States"),
    ("Brasil", "Brazil"),
    ("Presencial", "On-Site"),
    ("Híbrido", "Hybrid"),
    ("Hibrido", "Hybrid"),
    ("Remoto", "Remote"),
)

_EN_TO_PT_ROLES: tuple[tuple[str, str], ...] = (
    ("Creator / Developer", "Criador / Desenvolvedor"),
    ("Academic Teaching Assistant", "Monitor Acadêmico"),
    ("Teaching Assistant", "Monitor Acadêmico"),
    ("Full-Stack Software Engineer", "Engenheiro de Software Full-Stack"),
    ("Full-Stack Developer", "Desenvolvedor Full-Stack"),
    ("Full Stack Developer", "Desenvolvedor Full-Stack"),
    ("Solutions Developer", "Desenvolvedor de Soluções"),
    ("Software Engineer", "Engenheiro de Software"),
    ("Backend Software Engineer", "Engenheiro de Software Backend"),
    ("Backend Developer", "Desenvolvedor Backend"),
    ("Frontend Developer", "Desenvolvedor Frontend"),
    ("Data Engineer", "Engenheiro de Dados"),
    ("AI Engineer", "Engenheiro de IA"),
    ("Computer Science Core", "Fundamentos de Ciência da Computação"),
    ("Creator", "Criador"),
    ("Developer", "Desenvolvedor"),
)

_PT_TO_EN_ROLES: tuple[tuple[str, str], ...] = (
    ("Criador / Desenvolvedor", "Creator / Developer"),
    ("Monitor Acadêmico", "Teaching Assistant"),
    ("Desenvolvedor Full-Stack", "Full-Stack Developer"),
    ("Desenvolvedor de Soluções", "Solutions Developer"),
    ("Engenheiro de Software", "Software Engineer"),
    ("Desenvolvedor Backend", "Backend Developer"),
    ("Desenvolvedor Frontend", "Frontend Developer"),
    ("Engenheiro de Dados", "Data Engineer"),
    ("Engenheiro de IA", "AI Engineer"),
)

_EN_TO_PT_LANGUAGES: tuple[tuple[str, str], ...] = (
    ("English", "Inglês"),
    ("Portuguese", "Português"),
    ("Spanish", "Espanhol"),
    ("French", "Francês"),
    ("German", "Alemão"),
    ("B2 Certified", "Certificação B2"),
    ("C1 Certified", "Certificação C1"),
    ("C2 Certified", "Certificação C2"),
    ("Fluent", "Fluente"),
    ("Native", "Nativo"),
    ("Advanced", "Avançado"),
    ("Intermediate", "Intermediário"),
    ("Basic", "Básico"),
    ("Certified", "Certificado"),
)

_PT_TO_EN_LANGUAGES: tuple[tuple[str, str], ...] = (
    ("Inglês", "English"),
    ("Ingles", "English"),
    ("Português", "Portuguese"),
    ("Portugues", "Portuguese"),
    ("Espanhol", "Spanish"),
    ("Francês", "French"),
    ("Alemão", "German"),
    ("Certificação B2", "B2 Certified"),
    ("Certificação C1", "C1 Certified"),
    ("Certificação C2", "C2 Certified"),
    ("Fluente", "Fluent"),
    ("Nativo", "Native"),
    ("Avançado", "Advanced"),
    ("Intermediário", "Intermediate"),
    ("Básico", "Basic"),
    ("Certificado", "Certified"),
)

_EN_TO_PT_DEGREES: tuple[tuple[str, str], ...] = (
    ("Bachelor of Science in Computer Science", "Bacharelado em Ciência da Computação"),
    ("B.Sc. in Computer Science", "Bacharelado em Ciência da Computação"),
    ("Bachelor of Science in Software Engineering", "Bacharelado em Engenharia de Software"),
    ("Bachelor of Science in", "Bacharelado em"),
    ("Master of Science in", "Mestrado em"),
)

_PT_TO_EN_DEGREES: tuple[tuple[str, str], ...] = (
    ("Bacharelado em Ciência da Computação", "Bachelor of Science in Computer Science"),
    ("Bacharelado em Engenharia de Software", "Bachelor of Science in Software Engineering"),
    ("Bacharelado em", "Bachelor of Science in"),
    ("Mestrado em", "Master of Science in"),
)


def _apply_replacements(value: str, replacements: tuple[tuple[str, str], ...]) -> str:
    result = value
    for source, target in replacements:
        pattern = re.compile(rf"(?<![A-Za-zÀ-ÿ]){re.escape(source)}(?![A-Za-zÀ-ÿ])", re.IGNORECASE)
        result = pattern.sub(target, result)
    return result


def localize_date(value: str, language: str) -> str:
    """Translates month abbreviations/names and 'Present' tokens to the target resume language."""
    if not value.strip():
        return value
    table = _EN_TO_PT_DATES if language == "pt" else _PT_TO_EN_DATES
    return _apply_replacements(value, table)


def localize_location(value: str, language: str) -> str:
    """Translates country and work-model markers (Hybrid, On-Site, Remote) to the target language."""
    if not value.strip():
        return value
    table = _EN_TO_PT_LOCATIONS if language == "pt" else _PT_TO_EN_LOCATIONS
    return _apply_replacements(value, table)


def localize_role(role: str, language: str, override: str | None = None) -> str:
    """Returns LLM-localized role override when provided, falling back to deterministic translation."""
    if override and override.strip():
        return override.strip()
    if not role.strip():
        return role
    table = _EN_TO_PT_ROLES if language == "pt" else _PT_TO_EN_ROLES
    return _apply_replacements(role, table)


def localize_language_entry(entry: LanguageEntry, language: str) -> LanguageEntry:
    """Localizes language name and proficiency string to the target resume language."""
    table = _EN_TO_PT_LANGUAGES if language == "pt" else _PT_TO_EN_LANGUAGES
    return LanguageEntry(
        language=_apply_replacements(entry.language, table),
        proficiency=_apply_replacements(entry.proficiency, table),
    )


def localize_languages(
    profile_languages: list[LanguageEntry],
    localized_languages: list[LanguageEntry],
    language: str,
) -> list[LanguageEntry]:
    """Resolves localized language entries, preferring LLM translations with deterministic fallback."""
    source = localized_languages or profile_languages
    return [localize_language_entry(item, language) for item in source]


def localize_education_entries(
    profile_education: list[EducationEntry],
    localized_education: list[EducationEntry],
    language: str,
) -> list[EducationEntry]:
    """Resolves localized education entries, ensuring dates, locations, and degree titles match target language."""
    source = localized_education or profile_education
    degree_table = _EN_TO_PT_DEGREES if language == "pt" else _PT_TO_EN_DEGREES
    return [
        EducationEntry(
            institution=entry.institution,
            degree=_apply_replacements(entry.degree, degree_table),
            location=localize_location(entry.location, language),
            start_date=localize_date(entry.start_date, language),
            end_date=localize_date(entry.end_date, language),
            highlights=list(entry.highlights),
        )
        for entry in source
    ]
