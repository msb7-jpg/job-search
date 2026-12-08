"""AI Evals for Recruiter Outreach DM (format constraints + LLM-as-a-Judge)."""

from __future__ import annotations

from app.models.profile import ExperienceBullet, ExperienceEntry, MasterProfile, ProfileIdentity, SkillGroup
from app.outreach.service import generate_outreach_dm
from tests.evals.conftest import judge_with_llm


def test_eval_outreach_dm_contract_and_semantics(live_llm_settings) -> None:
    """Validate outreach DM length/format constraints and semantic grounding via LLM-as-a-Judge."""
    profile = MasterProfile(
        identity=ProfileIdentity(full_name="Lucas Mendes", location="Recife, PE"),
        default_summary="Junior Backend Engineer experienced in Python, FastAPI, and SQLite.",
        experiences=[
            ExperienceEntry(
                id="exp_recife",
                company="Recife Cloud",
                role="Junior Python Developer",
                bullets=[
                    ExperienceBullet(
                        id="exp_recife_1",
                        text="Developed FastAPI endpoints and background workers for SaaS billing.",
                        tags=["python", "fastapi"],
                    )
                ],
            )
        ],
        skill_groups=[SkillGroup(category="Backend", skills=["Python", "FastAPI", "SQLite"])],
    )

    dm_text = generate_outreach_dm(
        job_title="Junior Python Backend Engineer",
        company="CloudNova",
        description_md="Looking for a Junior Python/FastAPI developer to build reliable REST APIs.",
        recruiter_linkedin_url="https://www.linkedin.com/in/ana-costa-1234/",
        profile=profile,
        settings=live_llm_settings,
    )

    assert 100 <= len(dm_text) <= 900
    assert "```" not in dm_text
    assert "[Your Name]" not in dm_text
    assert "CloudNova" in dm_text

    passed, reason = judge_with_llm(
        criterion=(
            "The message must be a natural LinkedIn DM addressed to a recruiter for the "
            "'Junior Python Backend Engineer' role at 'CloudNova', mentioning Python or FastAPI, "
            "with no bracketed placeholders and staying faithful to this candidate profile:\n"
            f"{profile.to_llm_summary_text()}"
        ),
        artifact_text=dm_text,
        active_settings=live_llm_settings,
    )
    assert passed, f"LLM-as-a-Judge failed: {reason}"
