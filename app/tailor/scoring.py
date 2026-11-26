"""Cálculo determinístico de aderência ATS e pontuação por seção para o Review Studio."""

import re
from collections import Counter

from app.tailor.models import (
    AtsScoreBreakdown,
    AtsSectionScore,
    MasterProfile,
    TailoredDiff,
    VerificationWarning,
)

MAX_RESUME_PAGES = 2
_MAX_JD_KEYWORDS = 20

_TOKEN_RE = re.compile(r"[a-z0-9][a-z0-9+#./-]{1,}")

_STOPWORDS_RAW = (
    "about across after also and any are para pelo pela pelos pelas como com das dos uma uns umas "
    "que por mais menos entre sobre nos nas seu sua seus suas ser ter estar vaga empresa trabalho "
    "equipe time buscamos requisitos diferenciais beneficios benefícios candidato atuação atuacao "
    "experiência experiencia conhecimento conhecimentos desenvolvimento build building can company "
    "experience for from have into job looking more must not our out position requirements "
    "responsibilities role skills strong team that the their this using will with work working "
    "years you your"
)
_STOPWORDS = frozenset(_STOPWORDS_RAW.split())

_DEGREE_TERMS = (
    "computer science",
    "software engineering",
    "ciência da computação",
    "ciencia da computacao",
    "engenharia",
    "bachelor",
    "graduação",
    "graduacao",
    "degree",
    "university",
    "universidade",
)

_LANGUAGE_TERMS = ("english", "inglês", "ingles", "portuguese", "português", "portugues", "spanish", "espanhol")


def _clamp_score(value: float) -> int:
    return max(0, min(100, round(value)))


def _tokenize(text: str) -> list[str]:
    lowered = (text or "").lower()
    raw_tokens = _TOKEN_RE.findall(lowered)
    return [tok.strip(".,;:!?()[]{}'\"") for tok in raw_tokens if len(tok.strip(".,;:!?()[]{}'\"")) >= 2]


def _extract_jd_keywords(job_title: str, description_md: str) -> list[str]:
    title_tokens = [tok for tok in _tokenize(job_title) if tok not in _STOPWORDS and not tok.isdigit()]
    body_tokens = [tok for tok in _tokenize(description_md) if tok not in _STOPWORDS and not tok.isdigit()]
    counts = Counter(body_tokens)
    for title_tok in title_tokens:
        counts[title_tok] += 3
    return [term for term, _ in counts.most_common(_MAX_JD_KEYWORDS)]


def _collect_resume_text(profile: MasterProfile, diff: TailoredDiff | None = None) -> str:
    headline = (diff.headline if diff and diff.headline else profile.identity.headline) or ""
    summary = (diff.tailored_summary if diff and diff.tailored_summary else profile.default_summary) or ""
    segments: list[str] = [headline, summary]
    if diff and diff.bullet_overrides:
        segments.extend(diff.bullet_overrides.values())
    else:
        for exp in (*profile.experiences, *profile.academic_experiences):
            segments.extend([exp.role, exp.company])
            segments.extend(bullet.text for bullet in exp.bullets)
    skill_groups = diff.selected_skill_groups if diff and diff.selected_skill_groups else profile.skill_groups
    for group in skill_groups:
        segments.extend(group.skills)
    for edu in profile.education:
        segments.extend([edu.institution, edu.degree, *edu.highlights])
    for lang in profile.languages:
        segments.extend([lang.language, lang.proficiency])
    return "\n".join(part for part in segments if part)


def _score_keyword_match(jd_keywords: list[str], orig_tokens: set[str], tailored_tokens: set[str]) -> tuple[AtsSectionScore, int]:
    if not jd_keywords:
        section = AtsSectionScore(
            key="keyword_match",
            label="Keyword Match",
            score=100,
            delta=0,
            summary="No strict keywords extracted",
        )
        return section, 100

    orig_matched = [term for term in jd_keywords if term in orig_tokens]
    tailored_matched = [term for term in jd_keywords if term in tailored_tokens]
    missing = [term for term in jd_keywords if term not in tailored_tokens]

    orig_score = _clamp_score((len(orig_matched) / len(jd_keywords)) * 100)
    tailored_score = _clamp_score((len(tailored_matched) / len(jd_keywords)) * 100)
    section = AtsSectionScore(
        key="keyword_match",
        label="Keyword Match",
        score=tailored_score,
        delta=tailored_score - orig_score,
        summary=f"{len(tailored_matched)} of {len(jd_keywords)} keywords matched",
        matched_items=tailored_matched[:12],
        missing_items=missing[:8],
    )
    return section, orig_score


def _score_skills_alignment(
    profile: MasterProfile,
    diff: TailoredDiff,
    jd_text_lower: str,
) -> tuple[AtsSectionScore, int]:
    orig_skills = [skill for group in profile.skill_groups for skill in group.skills]
    tailored_groups = diff.selected_skill_groups or profile.skill_groups
    tailored_skills = [skill for group in tailored_groups for skill in group.skills]

    orig_matched = [skill for skill in orig_skills if skill.lower() in jd_text_lower]
    tailored_matched = [skill for skill in tailored_skills if skill.lower() in jd_text_lower]
    missing_notes = [item.strip() for item in diff.missing_keywords_honest_note if item.strip()]

    total_expected = len({skill.lower() for skill in tailored_matched}) + len(missing_notes)
    if total_expected == 0:
        orig_score = 75 if orig_skills else 40
        tailored_score = 80 if tailored_skills else 40
        summary = f"{len(tailored_skills)} profile skills listed"
    else:
        orig_hits = len({skill.lower() for skill in orig_matched})
        tailored_hits = len({skill.lower() for skill in tailored_matched})
        orig_score = _clamp_score((orig_hits / total_expected) * 100)
        tailored_score = _clamp_score((tailored_hits / total_expected) * 100)
        summary = f"{tailored_hits} of {total_expected} key skills aligned"

    section = AtsSectionScore(
        key="skills_alignment",
        label="Skills Alignment",
        score=tailored_score,
        delta=tailored_score - orig_score,
        summary=summary,
        matched_items=list(dict.fromkeys(tailored_matched))[:10],
        missing_items=missing_notes[:8],
    )
    return section, orig_score


def _score_experience_relevance(
    profile: MasterProfile,
    diff: TailoredDiff,
    jd_keywords: list[str],
) -> tuple[AtsSectionScore, int]:
    orig_bullets = list(profile.all_experience_bullets().values())
    tailored_bullets = list(diff.bullet_overrides.values()) if diff.bullet_overrides else orig_bullets

    target_terms = jd_keywords[:12]
    if not target_terms or not tailored_bullets:
        base_score = 60 if orig_bullets else 20
        final_score = 70 if tailored_bullets else 20
        section = AtsSectionScore(
            key="experience_relevance",
            label="Experience Relevance",
            score=final_score,
            delta=final_score - base_score,
            summary=f"{len(tailored_bullets)} experience bullets selected",
        )
        return section, base_score

    orig_tokens = set(_tokenize("\n".join(orig_bullets)))
    tailored_tokens = set(_tokenize("\n".join(tailored_bullets)))

    orig_covered = [term for term in target_terms if term in orig_tokens]
    tailored_covered = [term for term in target_terms if term in tailored_tokens]
    missing = [term for term in target_terms if term not in tailored_tokens]

    orig_score = _clamp_score((len(orig_covered) / len(target_terms)) * 100)
    tailored_score = _clamp_score((len(tailored_covered) / len(target_terms)) * 100)
    section = AtsSectionScore(
        key="experience_relevance",
        label="Experience Relevance",
        score=tailored_score,
        delta=tailored_score - orig_score,
        summary=f"{len(tailored_covered)} of {len(target_terms)} role topics covered",
        matched_items=tailored_covered[:10],
        missing_items=missing[:6],
    )
    return section, orig_score


def _score_qualifications_match(profile: MasterProfile, jd_text_lower: str) -> tuple[AtsSectionScore, int]:
    checks: list[tuple[str, bool]] = []
    asks_degree = any(term in jd_text_lower for term in _DEGREE_TERMS)
    if asks_degree or profile.education:
        checks.append(("Education", bool(profile.education)))

    asks_language = any(term in jd_text_lower for term in _LANGUAGE_TERMS)
    if asks_language or profile.languages:
        checks.append(("Languages", bool(profile.languages)))

    if profile.academic_experiences:
        checks.append(("Academic & Monitorias", True))

    if profile.experiences:
        checks.append(("Work History", True))

    if not checks:
        checks.append(("Candidate Profile", bool(profile.default_summary)))

    met_items = [label for label, passed in checks if passed]
    missing_items = [label for label, passed in checks if not passed]
    score = _clamp_score((len(met_items) / len(checks)) * 100)
    section = AtsSectionScore(
        key="qualifications_match",
        label="Qualifications Match",
        score=score,
        delta=0,
        summary=f"{len(met_items)} of {len(checks)} requirements met",
        matched_items=met_items,
        missing_items=missing_items,
    )
    return section, score


def _score_formatting_readability(
    profile: MasterProfile,
    diff: TailoredDiff,
    page_count: int,
    warnings: list[VerificationWarning],
) -> tuple[AtsSectionScore, int]:
    non_overflow_warnings = [warn for warn in warnings if warn.warning_type != "overflow_pages"]
    effective_summary = (diff.tailored_summary or profile.default_summary).strip()
    checks: list[tuple[str, bool]] = [
        (f"Within {MAX_RESUME_PAGES}-page limit", page_count <= MAX_RESUME_PAGES),
        ("Verified metrics (0 hallucinations)", len(non_overflow_warnings) == 0),
        ("Concise summary", 20 <= len(effective_summary) <= 650),
        ("Contact info complete", bool(profile.identity.full_name and (profile.identity.email or profile.identity.linkedin_url))),
    ]

    passed_items = [label for label, passed in checks if passed]
    failed_items = [label for label, passed in checks if not passed]
    score = _clamp_score((len(passed_items) / len(checks)) * 100)
    section = AtsSectionScore(
        key="formatting_readability",
        label="Formatting & Readability",
        score=score,
        delta=0,
        summary=f"{len(passed_items)} of {len(checks)} checks passing",
        matched_items=passed_items,
        missing_items=failed_items,
    )
    return section, score


def compute_ats_breakdown(
    profile: MasterProfile,
    diff: TailoredDiff,
    job_title: str,
    description_md: str,
    page_count: int = 1,
    warnings: list[VerificationWarning] | None = None,
) -> AtsScoreBreakdown:
    """Calcula pontuação geral ATS e detalhamento das 5 seções de forma 100% determinística."""
    active_warnings = warnings or []
    jd_keywords = _extract_jd_keywords(job_title, description_md)
    jd_text_lower = f"{job_title}\n{description_md}".lower()

    orig_tokens = set(_tokenize(_collect_resume_text(profile)))
    tailored_tokens = set(_tokenize(_collect_resume_text(profile, diff)))

    keyword_sec, orig_keyword = _score_keyword_match(jd_keywords, orig_tokens, tailored_tokens)
    skills_sec, orig_skills = _score_skills_alignment(profile, diff, jd_text_lower)
    exp_sec, orig_exp = _score_experience_relevance(profile, diff, jd_keywords)
    qual_sec, orig_qual = _score_qualifications_match(profile, jd_text_lower)
    fmt_sec, orig_fmt = _score_formatting_readability(profile, diff, page_count, active_warnings)

    overall_score = _clamp_score(
        keyword_sec.score * 0.30 + skills_sec.score * 0.25 + exp_sec.score * 0.25 + qual_sec.score * 0.10 + fmt_sec.score * 0.10
    )
    original_score = _clamp_score(orig_keyword * 0.30 + orig_skills * 0.25 + orig_exp * 0.25 + orig_qual * 0.10 + orig_fmt * 0.10)

    return AtsScoreBreakdown(
        overall_score=overall_score,
        original_score=original_score,
        improvement=overall_score - original_score,
        sections=[keyword_sec, skills_sec, exp_sec, qual_sec, fmt_sec],
    )
