"""Cálculo híbrido determinístico de aderência ATS (rubrica estruturada + Unicode NFKD)."""

from app.models.profile import MasterProfile
from app.tailor.models import (
    AtsScoreBreakdown,
    AtsSectionScore,
    JdRubric,
    TailoredDiff,
    VerificationWarning,
)
from app.tailor.scoring_sections import (
    clamp_score as _clamp_score,
    pct as _pct,
    score_keyword_match as _score_keyword_match,
    score_skills_alignment as _score_skills_alignment,
)
from app.tailor.text_utils import collect_resume_text, extract_fallback_keywords, normalize_text, term_in_text

MAX_RESUME_PAGES = 2

_DEGREE_TERMS = (
    "computer science",
    "software engineering",
    "ciencia da computacao",
    "engenharia",
    "bachelor",
    "graduacao",
    "degree",
    "university",
    "universidade",
)
_LANGUAGE_TERMS = ("english", "ingles", "portuguese", "portugues", "spanish", "espanhol")


def _score_experience_relevance(
    profile: MasterProfile,
    diff: TailoredDiff,
    rubric: JdRubric | None,
    job_title: str,
    description_md: str,
) -> tuple[AtsSectionScore, int]:
    original_bullets = profile.all_experience_bullets()
    valid_ids = set(original_bullets.keys())

    if rubric and rubric.responsibilities:
        selected_ids = (set(diff.selected_bullet_ids) & valid_ids) if diff.selected_bullet_ids else valid_ids
        orig_cov = [resp.topic for resp in rubric.responsibilities if any(bid in valid_ids for bid in resp.evidence_bullet_ids)]
        tail_cov = [resp.topic for resp in rubric.responsibilities if any(bid in selected_ids for bid in resp.evidence_bullet_ids)]
        missing = [resp.topic for resp in rubric.responsibilities if resp.topic not in set(tail_cov)]
        orig_score = _pct(len(orig_cov), len(rubric.responsibilities))
        tailored_score = _pct(len(tail_cov), len(rubric.responsibilities))
        section = AtsSectionScore(
            key="experience_relevance",
            label="Experience Relevance",
            score=tailored_score,
            delta=tailored_score - orig_score,
            summary=f"{len(tail_cov)} of {len(rubric.responsibilities)} responsibilities covered",
            matched_items=tail_cov[:10],
            missing_items=missing[:6],
        )
        return section, orig_score

    target_terms = extract_fallback_keywords(job_title, description_md)[:12]
    active_bullets = list(diff.effective_bullets(original_bullets).values())
    if not target_terms or not active_bullets:
        base_score = 60 if original_bullets else 20
        final_score = 70 if active_bullets else 20
        return (
            AtsSectionScore(
                key="experience_relevance",
                label="Experience Relevance",
                score=final_score,
                delta=final_score - base_score,
                summary=f"{len(active_bullets)} experience bullets selected",
            ),
            base_score,
        )

    orig_norm = normalize_text("\n".join(original_bullets.values()))
    tail_norm = normalize_text("\n".join(active_bullets))
    orig_cov = [term for term in target_terms if term_in_text(term, orig_norm)]
    tail_cov = [term for term in target_terms if term_in_text(term, tail_norm)]
    missing = [term for term in target_terms if not term_in_text(term, tail_norm)]
    orig_score = _pct(len(orig_cov), len(target_terms))
    tailored_score = _pct(len(tail_cov), len(target_terms))
    section = AtsSectionScore(
        key="experience_relevance",
        label="Experience Relevance",
        score=tailored_score,
        delta=tailored_score - orig_score,
        summary=f"{len(tail_cov)} of {len(target_terms)} responsibilities covered",
        matched_items=tail_cov[:10],
        missing_items=missing[:6],
    )
    return section, orig_score


def _score_qualifications_match(profile: MasterProfile, rubric: JdRubric | None, jd_norm: str) -> tuple[AtsSectionScore, int]:
    if rubric and rubric.qualifications:
        met = [qual.requirement for qual in rubric.qualifications if qual.met]
        missing = [qual.requirement for qual in rubric.qualifications if not qual.met]
        score = _pct(len(met), len(rubric.qualifications))
        return AtsSectionScore(
            key="qualifications_match",
            label="Qualifications Match",
            score=score,
            delta=0,
            summary=f"{len(met)} of {len(rubric.qualifications)} requirements met",
            matched_items=met,
            missing_items=missing,
        ), score

    checks: list[tuple[str, bool]] = []
    if any(term in jd_norm for term in _DEGREE_TERMS) or profile.education:
        checks.append(("Education", bool(profile.education)))
    if any(term in jd_norm for term in _LANGUAGE_TERMS) or profile.languages:
        checks.append(("Languages", bool(profile.languages)))
    if profile.academic_experiences:
        checks.append(("Academic & Monitorias", True))
    if profile.experiences:
        checks.append(("Work History", True))
    if not checks:
        checks.append(("Candidate Profile", bool(profile.default_summary)))

    met_items = [label for label, passed in checks if passed]
    missing_items = [label for label, passed in checks if not passed]
    score = _pct(len(met_items), len(checks))
    return AtsSectionScore(
        key="qualifications_match",
        label="Qualifications Match",
        score=score,
        delta=0,
        summary=f"{len(met_items)} of {len(checks)} requirements met",
        matched_items=met_items,
        missing_items=missing_items,
    ), score


def _score_formatting_readability(
    profile: MasterProfile,
    diff: TailoredDiff,
    rubric: JdRubric | None,
    page_count: int,
    warnings: list[VerificationWarning],
) -> tuple[AtsSectionScore, int]:
    hallucination_warnings = [warn for warn in warnings if warn.warning_type in ("unknown_bullet_id", "new_number")]
    effective_summary = (diff.tailored_summary or profile.default_summary).strip()
    checks: list[tuple[str, bool]] = [
        (f"Within {MAX_RESUME_PAGES}-page limit", page_count <= MAX_RESUME_PAGES),
        ("Verified metrics (0 hallucinations)", len(hallucination_warnings) == 0),
        ("Concise summary", 20 <= len(effective_summary) <= 650),
        ("Contact info complete", bool(profile.identity.full_name and (profile.identity.email or profile.identity.linkedin_url))),
    ]
    if rubric and rubric.readability_checks:
        for item in rubric.readability_checks[:4]:
            label = item.label.strip()
            if label:
                checks.append((label, item.passed))
    passed = [label for label, ok in checks if ok]
    failed = [label for label, ok in checks if not ok]
    score = _pct(len(passed), len(checks))
    return (
        AtsSectionScore(
            key="formatting_readability",
            label="Formatting & Readability",
            score=score,
            delta=0,
            summary=f"{len(passed)} of {len(checks)} checks passing",
            matched_items=passed,
            missing_items=failed,
        ),
        score,
    )


def compute_ats_breakdown(
    profile: MasterProfile,
    diff: TailoredDiff,
    job_title: str,
    description_md: str,
    page_count: int = 1,
    warnings: list[VerificationWarning] | None = None,
) -> AtsScoreBreakdown:
    """Calcula pontuação geral ATS e detalhamento das 5 seções de forma determinística."""
    rubric = diff.jd_rubric
    jd_norm = normalize_text(f"{job_title}\n{description_md}")
    orig_norm = normalize_text(collect_resume_text(profile))
    tailored_norm = normalize_text(collect_resume_text(profile, diff))

    keyword_sec, orig_keyword = _score_keyword_match(rubric, job_title, description_md, orig_norm, tailored_norm)
    skills_sec, orig_skills = _score_skills_alignment(profile, diff, rubric, jd_norm, orig_norm, tailored_norm)
    exp_sec, orig_exp = _score_experience_relevance(profile, diff, rubric, job_title, description_md)
    qual_sec, orig_qual = _score_qualifications_match(profile, rubric, jd_norm)
    fmt_sec, orig_fmt = _score_formatting_readability(profile, diff, rubric, page_count, warnings or [])

    overall = _clamp_score(
        keyword_sec.score * 0.30 + skills_sec.score * 0.25 + exp_sec.score * 0.25 + qual_sec.score * 0.10 + fmt_sec.score * 0.10
    )
    original = _clamp_score(orig_keyword * 0.30 + orig_skills * 0.25 + orig_exp * 0.25 + orig_qual * 0.10 + orig_fmt * 0.10)

    return AtsScoreBreakdown(
        overall_score=overall,
        original_score=original,
        improvement=overall - original,
        sections=[keyword_sec, skills_sec, exp_sec, qual_sec, fmt_sec],
    )
