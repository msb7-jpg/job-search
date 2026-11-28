"""Funções auxiliares de pontuação por seção ATS (Keyword Match e Skills Alignment)."""

from app.models.profile import MasterProfile
from app.tailor.models import AtsSectionScore, JdRubric, TailoredDiff
from app.tailor.text_utils import dedupe_terms, extract_fallback_keywords, normalize_text, term_in_text


def clamp_score(value: float) -> int:
    return max(0, min(100, round(value)))


def pct(hits: int, total: int) -> int:
    return clamp_score((hits / total) * 100) if total else 100


def _evidence_present(evidence_terms: list[str], resume_norm: str, bullet_ids: set[str]) -> bool:
    if not evidence_terms:
        return True
    return any(term in bullet_ids or term_in_text(term, resume_norm) for term in evidence_terms if term.strip())


def score_keyword_match(
    rubric: JdRubric | None,
    job_title: str,
    description_md: str,
    orig_norm: str,
    tailored_norm: str,
) -> tuple[AtsSectionScore, int]:
    keywords = dedupe_terms(rubric.ats_keywords) if rubric and rubric.ats_keywords else extract_fallback_keywords(job_title, description_md)
    if not keywords:
        return (
            AtsSectionScore(
                key="keyword_match",
                label="Keyword Match",
                score=100,
                delta=0,
                summary="No strict keywords extracted",
            ),
            100,
        )

    orig_matched = [term for term in keywords if term_in_text(term, orig_norm)]
    tailored_matched = [term for term in keywords if term_in_text(term, tailored_norm)]
    missing = [term for term in keywords if not term_in_text(term, tailored_norm)]
    orig_score = pct(len(orig_matched), len(keywords))
    tailored_score = pct(len(tailored_matched), len(keywords))
    section = AtsSectionScore(
        key="keyword_match",
        label="Keyword Match",
        score=tailored_score,
        delta=tailored_score - orig_score,
        summary=f"{len(tailored_matched)} of {len(keywords)} keywords matched",
        matched_items=tailored_matched[:12],
        missing_items=missing[:8],
    )
    return section, orig_score


def _score_semantic_skill_alignments(
    profile: MasterProfile,
    diff: TailoredDiff,
    rubric: JdRubric,
    orig_resume_norm: str,
    tailored_resume_norm: str,
) -> tuple[AtsSectionScore, int]:
    valid_ids = set(profile.all_experience_bullets().keys())
    selected_ids = (set(diff.selected_bullet_ids) & valid_ids) if diff.selected_bullet_ids else valid_ids
    seen_skills: set[str] = set()
    aligned_orig: list[str] = []
    aligned_tailored: list[str] = []
    missing_skills: list[str] = []

    for item in rubric.skill_alignments:
        skill_name = item.skill.strip()
        norm_key = normalize_text(skill_name)
        if not skill_name or norm_key in seen_skills:
            continue
        seen_skills.add(norm_key)
        if item.met and _evidence_present(item.matched_by, orig_resume_norm, valid_ids):
            aligned_orig.append(skill_name)
        if item.met and _evidence_present(item.matched_by, tailored_resume_norm, selected_ids):
            aligned_tailored.append(skill_name)
        else:
            missing_skills.append(skill_name)

    total_items = len(seen_skills)
    orig_score = pct(len(aligned_orig), total_items)
    tailored_score = pct(len(aligned_tailored), total_items)
    section = AtsSectionScore(
        key="skills_alignment",
        label="Skills Alignment",
        score=tailored_score,
        delta=tailored_score - orig_score,
        summary=f"{len(aligned_tailored)} of {total_items} key skills aligned",
        matched_items=aligned_tailored[:10],
        missing_items=missing_skills[:8],
    )
    return section, orig_score


def score_skills_alignment(
    profile: MasterProfile,
    diff: TailoredDiff,
    rubric: JdRubric | None,
    jd_norm: str,
    orig_resume_norm: str,
    tailored_resume_norm: str,
) -> tuple[AtsSectionScore, int]:
    if rubric and rubric.skill_alignments:
        return _score_semantic_skill_alignments(profile, diff, rubric, orig_resume_norm, tailored_resume_norm)

    orig_skills = [skill for group in profile.skill_groups for skill in group.skills]
    tailored_groups = diff.selected_skill_groups or profile.skill_groups
    tailored_skills = [skill for group in tailored_groups for skill in group.skills]

    if rubric and rubric.required_skills:
        required = dedupe_terms(rubric.required_skills)
        orig_norm = normalize_text(" ".join(orig_skills))
        tailored_norm = normalize_text(" ".join(tailored_skills))
        orig_matched = [skill for skill in required if term_in_text(skill, orig_norm)]
        tailored_matched = [skill for skill in required if term_in_text(skill, tailored_norm)]
        missing = [skill for skill in required if not term_in_text(skill, tailored_norm)]
        orig_score = pct(len(orig_matched), len(required))
        tailored_score = pct(len(tailored_matched), len(required))
        summary = f"{len(tailored_matched)} of {len(required)} key skills aligned"
    else:
        orig_matched = [skill for skill in orig_skills if term_in_text(skill, jd_norm)]
        tailored_matched = [skill for skill in tailored_skills if term_in_text(skill, jd_norm)]
        missing = [item.strip() for item in diff.missing_keywords_honest_note if item.strip()]
        total_expected = len({normalize_text(skill) for skill in tailored_matched}) + len(missing)
        if total_expected == 0:
            orig_score = 75 if orig_skills else 40
            tailored_score = 80 if tailored_skills else 40
            summary = f"{len(tailored_skills)} profile skills listed"
        else:
            orig_hits = len({normalize_text(skill) for skill in orig_matched})
            tailored_hits = len({normalize_text(skill) for skill in tailored_matched})
            orig_score = pct(orig_hits, total_expected)
            tailored_score = pct(tailored_hits, total_expected)
            summary = f"{tailored_hits} of {total_expected} key skills aligned"

    section = AtsSectionScore(
        key="skills_alignment",
        label="Skills Alignment",
        score=tailored_score,
        delta=tailored_score - orig_score,
        summary=summary,
        matched_items=list(dict.fromkeys(tailored_matched))[:10],
        missing_items=missing[:8],
    )
    return section, orig_score
