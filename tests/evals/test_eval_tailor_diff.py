"""AI Evals for Resume Tailoring (TailoredDiff schema + anti-hallucination + LLM-as-a-Judge)."""

from __future__ import annotations

from app.models.profile import (
    EducationEntry,
    ExperienceBullet,
    ExperienceEntry,
    MasterProfile,
    ProfileIdentity,
    SkillGroup,
)
from app.tailor.models import TailoredDiff
from app.tailor.service import generate_tailored_diff
from tests.evals.conftest import judge_with_llm


def _sample_profile() -> MasterProfile:
    return MasterProfile(
        identity=ProfileIdentity(full_name="Eval Candidate", location="Recife, PE, Brazil"),
        default_summary="Software Engineer with experience in Python, FastAPI, React, and PostgreSQL.",
        experiences=[
            ExperienceEntry(
                id="exp_acme",
                company="Acme Labs",
                role="Junior Software Engineer",
                location="Remote",
                start_date="2024-01",
                end_date="Present",
                bullets=[
                    ExperienceBullet(
                        id="exp_acme_1",
                        text="Built REST APIs using Python and FastAPI, reducing endpoint latency by 30%.",
                        tags=["python", "fastapi"],
                    ),
                    ExperienceBullet(
                        id="exp_acme_2",
                        text="Created React and TypeScript dashboards backed by PostgreSQL.",
                        tags=["react", "typescript", "postgresql"],
                    ),
                ],
            )
        ],
        education=[
            EducationEntry(
                institution="UFPE",
                degree="B.Sc. Computer Science",
                start_date="2021",
                end_date="2025",
            )
        ],
        skill_groups=[
            SkillGroup(category="Backend", skills=["Python", "FastAPI", "PostgreSQL"]),
            SkillGroup(category="Frontend", skills=["React", "TypeScript"]),
        ],
    )


def test_eval_tailor_diff_contract_and_anti_hallucination(live_llm_settings) -> None:
    """Validate TailoredDiff schema, zero fabricated metrics/IDs, and semantic faithfulness."""
    profile = _sample_profile()
    diff, warnings = generate_tailored_diff(
        job_title="Junior Full-Stack Engineer (Python & React)",
        company="EvalCorp",
        description_md=(
            "We are hiring a Junior Full-Stack Engineer to build FastAPI backend services, "
            "PostgreSQL queries, and React + TypeScript user interfaces. Docker is a plus."
        ),
        profile=profile,
        include_cover_letter=True,
        settings=live_llm_settings,
    )

    assert isinstance(diff, TailoredDiff)
    assert diff.headline.strip() != ""
    assert diff.tailored_summary.strip() != ""
    assert len(diff.selected_bullet_ids) >= 1
    assert set(diff.selected_bullet_ids).issubset(set(profile.all_experience_bullets().keys()))

    critical_warnings = [item for item in warnings if item.code in ("NEW_NUMBER", "UNKNOWN_BULLET_ID")]
    assert critical_warnings == [], f"Unexpected hallucination warnings: {critical_warnings}"

    passed, reason = judge_with_llm(
        criterion=(
            "The tailored_summary must accurately reflect Python, FastAPI, React, or PostgreSQL experience "
            "without inventing any new company names, degrees, or numeric metrics not present in the profile."
        ),
        artifact_text=diff.tailored_summary,
        active_settings=live_llm_settings,
    )
    assert passed, f"LLM-as-a-Judge failed: {reason}"
