"""Candidate MasterProfile domain models and JSON persistence."""

import json
import os
from pathlib import Path

from pydantic import BaseModel, Field

from app.profiles.base import ScoringRule

_DEFAULT_DATA_DIR = Path(os.getenv("DATA_DIR", str(Path(__file__).resolve().parent.parent / "data")))
DEFAULT_MASTER_PROFILE_PATH = _DEFAULT_DATA_DIR / "master_profile.json"


class ProfileIdentity(BaseModel):
    full_name: str = ""
    headline: str = ""
    email: str = ""
    phone: str = ""
    location: str = ""
    linkedin_url: str = ""
    github_url: str = ""
    portfolio_url: str = ""


class ExperienceBullet(BaseModel):
    id: str
    text: str
    tags: list[str] = Field(default_factory=list)


class ExperienceEntry(BaseModel):
    id: str
    company: str
    role: str
    location: str = ""
    start_date: str = ""
    end_date: str = "Present"
    bullets: list[ExperienceBullet] = Field(default_factory=list)


class EducationEntry(BaseModel):
    institution: str
    degree: str
    location: str = ""
    start_date: str = ""
    end_date: str = ""
    highlights: list[str] = Field(default_factory=list)


class SkillGroup(BaseModel):
    category: str
    skills: list[str] = Field(default_factory=list)


class LanguageEntry(BaseModel):
    language: str
    proficiency: str


class MasterProfile(BaseModel):
    """Structured candidate profile editable from the UI (zero hardcoded personal data)."""

    version: str = "v1"
    identity: ProfileIdentity = Field(default_factory=ProfileIdentity)
    default_summary: str = ""
    experiences: list[ExperienceEntry] = Field(default_factory=list)
    academic_experiences: list[ExperienceEntry] = Field(default_factory=list)
    education: list[EducationEntry] = Field(default_factory=list)
    skill_groups: list[SkillGroup] = Field(default_factory=list)
    languages: list[LanguageEntry] = Field(default_factory=list)
    qa_vault: dict[str, str] = Field(
        default_factory=lambda: {
            "salary_expectation_brl": "",
            "salary_expectation_usd": "",
            "notice_period": "",
            "work_authorization": "",
            "english_level": "",
        }
    )

    def all_experience_bullets(self) -> dict[str, str]:
        """Return {bullet_id: text} across professional and academic experiences."""
        bullets: dict[str, str] = {}
        for exp in (*self.experiences, *self.academic_experiences):
            for bullet in exp.bullets:
                bullets[bullet.id] = bullet.text
        return bullets

    def to_llm_summary_text(self) -> str:
        """Serialize the profile into a concise summary for the LLM Judge."""
        parts: list[str] = []
        if self.identity.full_name:
            parts.append(f"Candidato: {self.identity.full_name} ({self.identity.location})")
        if self.default_summary:
            parts.append(f"Resumo: {self.default_summary}")
        for exp in self.experiences:
            bullets_txt = "; ".join(bullet.text for bullet in exp.bullets[:4])
            parts.append(f"- {exp.role} @ {exp.company} ({exp.start_date} - {exp.end_date}): {bullets_txt}")
        for academic in self.academic_experiences:
            bullets_txt = "; ".join(bullet.text for bullet in academic.bullets[:3])
            parts.append(f"- [Acadêmico] {academic.role} @ {academic.company} ({academic.start_date} - {academic.end_date}): {bullets_txt}")
        if self.skill_groups:
            skills_txt = " | ".join(f"{group.category}: {', '.join(group.skills)}" for group in self.skill_groups)
            parts.append(f"Stack: {skills_txt}")
        if self.languages:
            langs_txt = ", ".join(f"{lang.language} ({lang.proficiency})" for lang in self.languages)
            parts.append(f"Idiomas: {langs_txt}")
        return "\n".join(parts)[:3500]


class ParsedResumeResult(BaseModel):
    """Result of the LLM resume parser: structured profile + suggested queries/skills."""

    profile: MasterProfile
    suggested_primary_skill: str | None = None
    suggested_skills_map: dict[str, str] = Field(default_factory=dict)
    suggested_scoring_rules: list[ScoringRule] = Field(default_factory=list)
    suggested_queries_jobs: list[str] = Field(default_factory=list)
    suggested_queries_ats: list[str] = Field(default_factory=list)
    suggested_inhire_terms: list[str] = Field(default_factory=list)


def load_master_profile(path: Path = DEFAULT_MASTER_PROFILE_PATH) -> MasterProfile:
    """Load MasterProfile from JSON, returning an empty profile if the file does not exist."""
    if path.exists():
        raw = json.loads(path.read_text(encoding="utf-8"))
        return MasterProfile.model_validate(raw)
    return MasterProfile()


def save_master_profile(profile: MasterProfile, path: Path = DEFAULT_MASTER_PROFILE_PATH) -> MasterProfile:
    """Persist MasterProfile to JSON on disk."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(profile.model_dump(mode="json"), indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    return profile
