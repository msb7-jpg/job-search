import json
from pathlib import Path

from pydantic import BaseModel, Field

from app.core.config import DATA_DIR
from app.profiles.base import ScoringRule

DEFAULT_MASTER_PROFILE_PATH = DATA_DIR / "master_profile.json"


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
    """Perfil mestre estruturado e editável pela UI (zero dados pessoais hardcoded)."""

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
        """Retorna mapa {bullet_id: text} combinando experiências profissionais e acadêmicas/monitorias."""
        bullets: dict[str, str] = {}
        for exp in (*self.experiences, *self.academic_experiences):
            for bullet in exp.bullets:
                bullets[bullet.id] = bullet.text
        return bullets

    def to_llm_summary_text(self) -> str:
        """Serializa o perfil em texto conciso para o LLM Judge."""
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
    """Resultado do parser LLM de currículo: perfil estruturado + queries/skills sugeridas."""

    profile: MasterProfile
    suggested_primary_skill: str | None = None
    suggested_skills_map: dict[str, str] = Field(default_factory=dict)
    suggested_scoring_rules: list[ScoringRule] = Field(default_factory=list)
    suggested_queries_jobs: list[str] = Field(default_factory=list)
    suggested_queries_ats: list[str] = Field(default_factory=list)
    suggested_inhire_terms: list[str] = Field(default_factory=list)


class AtsSectionScore(BaseModel):
    """Pontuação determinística de uma dimensão específica de aderência ATS."""

    key: str
    label: str
    score: int
    delta: int = 0
    summary: str = ""
    matched_items: list[str] = Field(default_factory=list)
    missing_items: list[str] = Field(default_factory=list)


class AtsScoreBreakdown(BaseModel):
    """Resumo determinístico de compatibilidade ATS antes e depois do tailoring."""

    overall_score: int
    original_score: int
    improvement: int
    sections: list[AtsSectionScore] = Field(default_factory=list)


class BulletRewrite(BaseModel):
    """Reescrita excepcional e justificada de um bullet existente."""

    text: str
    reason: str = ""
    target_term: str = ""


class JdResponsibility(BaseModel):
    """Responsabilidade da vaga mapeada para IDs de bullets que a comprovam."""

    topic: str
    evidence_bullet_ids: list[str] = Field(default_factory=list)


class JdQualification(BaseModel):
    """Requisito formal ou eliminatório da vaga avaliado contra o perfil."""

    requirement: str
    met: bool = False


class JdRubric(BaseModel):
    """Rubrica estruturada da vaga extraída na mesma chamada de tailoring."""

    ats_keywords: list[str] = Field(default_factory=list)
    required_skills: list[str] = Field(default_factory=list)
    responsibilities: list[JdResponsibility] = Field(default_factory=list)
    qualifications: list[JdQualification] = Field(default_factory=list)


class TailoredDiff(BaseModel):
    """Saída estruturada e restrita do LLM para adaptação de currículo sem alucinações."""

    language: str = "en"
    headline: str = ""
    tailored_summary: str = ""
    selected_skill_groups: list[SkillGroup] = Field(default_factory=list)
    selected_bullet_ids: list[str] = Field(default_factory=list)
    bullet_rewrites: dict[str, BulletRewrite] = Field(default_factory=dict)
    jd_rubric: JdRubric | None = None
    cover_letter_md: str = ""
    missing_keywords_honest_note: list[str] = Field(default_factory=list)
    ats_breakdown: AtsScoreBreakdown | None = None

    def effective_bullets(self, original_bullets: dict[str, str]) -> dict[str, str]:
        """Resolve {bullet_id: texto} preservando originais verbatim quando não há reescrita."""
        if not self.selected_bullet_ids and not self.bullet_rewrites:
            return dict(original_bullets)
        ordered_ids = list(dict.fromkeys([*self.selected_bullet_ids, *self.bullet_rewrites.keys()]))
        resolved: dict[str, str] = {}
        for bullet_id in ordered_ids:
            if bullet_id in self.bullet_rewrites:
                resolved[bullet_id] = self.bullet_rewrites[bullet_id].text
            elif bullet_id in original_bullets:
                resolved[bullet_id] = original_bullets[bullet_id]
        return resolved


class VerificationWarning(BaseModel):
    bullet_id: str
    warning_type: str
    details: str
    original_text: str = ""
    tailored_text: str = ""


def load_master_profile(path: Path = DEFAULT_MASTER_PROFILE_PATH) -> MasterProfile:
    if path.exists():
        raw = json.loads(path.read_text(encoding="utf-8"))
        return MasterProfile.model_validate(raw)
    return MasterProfile()


def save_master_profile(profile: MasterProfile, path: Path = DEFAULT_MASTER_PROFILE_PATH) -> MasterProfile:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(profile.model_dump(mode="json"), indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    return profile
