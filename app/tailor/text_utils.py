"""Utilitários de normalização Unicode PT/EN e extração lexical para ATS."""

import re
import unicodedata
from collections import Counter

from app.models.profile import MasterProfile
from app.tailor.models import TailoredDiff

_MAX_JD_KEYWORDS = 20
_TOKEN_RE = re.compile(r"[a-z0-9][a-z0-9+#./-]*")

STOPWORDS = frozenset(
    [
        "de",
        "da",
        "do",
        "das",
        "dos",
        "em",
        "no",
        "na",
        "nos",
        "nas",
        "ou",
        "se",
        "um",
        "uma",
        "uns",
        "umas",
        "ao",
        "aos",
        "as",
        "os",
        "com",
        "por",
        "para",
        "pelo",
        "pela",
        "pelos",
        "pelas",
        "que",
        "como",
        "mais",
        "menos",
        "entre",
        "sobre",
        "voce",
        "seu",
        "sua",
        "seus",
        "suas",
        "ser",
        "ter",
        "tem",
        "estar",
        "escrever",
        "codigo",
        "tecnico",
        "praticas",
        "solucoes",
        "problemas",
        "vaga",
        "empresa",
        "trabalho",
        "equipe",
        "time",
        "buscamos",
        "requisitos",
        "diferenciais",
        "beneficios",
        "candidato",
        "atuacao",
        "experiencia",
        "conhecimento",
        "conhecimentos",
        "desenvolvimento",
        "nao",
        "sim",
        "tambem",
        "alem",
        "disso",
        "about",
        "across",
        "after",
        "also",
        "and",
        "any",
        "are",
        "build",
        "building",
        "can",
        "company",
        "experience",
        "for",
        "from",
        "have",
        "into",
        "job",
        "looking",
        "more",
        "must",
        "not",
        "our",
        "out",
        "position",
        "requirements",
        "responsibilities",
        "role",
        "skills",
        "strong",
        "team",
        "that",
        "the",
        "their",
        "this",
        "using",
        "will",
        "with",
        "work",
        "working",
        "years",
        "you",
        "your",
    ]
)


def normalize_text(text: str) -> str:
    """Remove acentos via NFKD e normaliza espaços e caixa para comparação PT/EN."""
    decomposed = unicodedata.normalize("NFKD", text or "")
    ascii_folded = "".join(char for char in decomposed if not unicodedata.combining(char))
    return " ".join(ascii_folded.lower().split())


def tokenize_text(text: str) -> list[str]:
    """Tokeniza texto normalizado preservando termos técnicos e sem quebrar acentos."""
    tokens = [tok.strip(".,;:!?()[]{}'\"") for tok in _TOKEN_RE.findall(normalize_text(text))]
    return [tok for tok in tokens if len(tok) >= 2]


def term_in_text(term: str, normalized_text: str) -> bool:
    """Verifica presença lexical exata de um termo/frase em texto já normalizado."""
    norm_term = normalize_text(term)
    if not norm_term or not normalized_text:
        return False
    return bool(re.search(rf"(?<![a-z0-9]){re.escape(norm_term)}(?![a-z0-9])", normalized_text))


def dedupe_terms(terms: list[str]) -> list[str]:
    """Remove duplicatas, stopwords e termos vazios preservando ordem."""
    seen: set[str] = set()
    result: list[str] = []
    for raw_term in terms:
        term = raw_term.strip()
        norm = normalize_text(term)
        if term and norm and norm not in STOPWORDS and norm not in seen:
            seen.add(norm)
            result.append(term)
    return result


def extract_fallback_keywords(job_title: str, description_md: str) -> list[str]:
    """Extrai keywords de fallback caso uma rubrica não traga ats_keywords."""
    title_tokens = [tok for tok in tokenize_text(job_title) if tok not in STOPWORDS and not tok.isdigit()]
    body_tokens = [tok for tok in tokenize_text(description_md) if tok not in STOPWORDS and not tok.isdigit()]
    counts = Counter(body_tokens)
    for title_tok in title_tokens:
        counts[title_tok] += 3
    return [term for term, _ in counts.most_common(_MAX_JD_KEYWORDS)]


def collect_resume_text(profile: MasterProfile, diff: TailoredDiff | None = None) -> str:
    """Agrega todo o texto efetivo do currículo base ou tailored para cálculo lexical ATS."""
    headline = (diff.headline if diff and diff.headline else profile.identity.headline) or ""
    summary = (diff.tailored_summary if diff and diff.tailored_summary else profile.default_summary) or ""
    segments: list[str] = [headline, summary]
    original_bullets = profile.all_experience_bullets()
    active_bullets = diff.effective_bullets(original_bullets) if diff else original_bullets
    active_ids = set(active_bullets.keys())

    added_entry_ids = {added.entry_id for added in diff.added_bullets} if diff else set()

    for exp in (*profile.experiences, *profile.academic_experiences):
        if exp.id in added_entry_ids or any(bullet.id in active_ids for bullet in exp.bullets):
            segments.extend([exp.role, exp.company])
    for project in profile.projects:
        if project.id in added_entry_ids or any(bullet.id in active_ids for bullet in project.bullets):
            segments.extend([project.name, project.role, *project.tech_stack])
    segments.extend(active_bullets.values())

    skill_groups = diff.selected_skill_groups if diff and diff.selected_skill_groups else profile.skill_groups
    for group in skill_groups:
        segments.extend(group.skills)
    for edu in profile.education:
        segments.extend([edu.institution, edu.degree, *edu.highlights])
    for lang in profile.languages:
        segments.extend([lang.language, lang.proficiency])
    return "\n".join(part for part in segments if part)
