"""Tailoring-specific Pydantic schemas (TailoredDiff, ATS breakdown, JD rubric, verification)."""

from collections.abc import Callable

from pydantic import BaseModel, Field

from app.models.profile import EducationEntry, LanguageEntry, SkillGroup

ProgressCallback = Callable[[str, str, str], None]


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


class AddedBullet(BaseModel):
    """Novo bullet criado explicitamente sob instrução customizada do usuário."""

    id: str
    entry_id: str
    text: str
    reason: str = ""
    target_term: str = ""


class SkillAlignmentItem(BaseModel):
    """Mapeamento semântico de uma skill exigida pela vaga contra o perfil."""

    skill: str
    matched_by: list[str] = Field(default_factory=list)
    met: bool = False


class ReadabilityCheckItem(BaseModel):
    """Avaliação textual de legibilidade e clareza gerada pelo LLM."""

    label: str
    passed: bool = True


class JdResponsibility(BaseModel):
    """Responsabilidade da vaga mapeada para IDs de bullets que a comprovam."""

    topic: str
    evidence_bullet_ids: list[str] = Field(default_factory=list)
    evidence: str = ""


class JdQualification(BaseModel):
    """Requisito formal ou eliminatório da vaga avaliado contra o perfil."""

    requirement: str
    met: bool = False
    evidence: str = ""


class JdRubric(BaseModel):
    """Rubrica estruturada da vaga extraída na mesma chamada de tailoring."""

    ats_keywords: list[str] = Field(default_factory=list)
    required_skills: list[str] = Field(default_factory=list)
    skill_alignments: list[SkillAlignmentItem] = Field(default_factory=list)
    responsibilities: list[JdResponsibility] = Field(default_factory=list)
    qualifications: list[JdQualification] = Field(default_factory=list)
    readability_checks: list[ReadabilityCheckItem] = Field(default_factory=list)


class TailoredDiff(BaseModel):
    """Saída estruturada e restrita do LLM para adaptação de currículo sem alucinações."""

    language: str = "en"
    headline: str = ""
    tailored_summary: str = ""
    selected_skill_groups: list[SkillGroup] = Field(default_factory=list)
    selected_bullet_ids: list[str] = Field(default_factory=list)
    bullet_rewrites: dict[str, BulletRewrite] = Field(default_factory=dict)
    added_bullets: list[AddedBullet] = Field(default_factory=list)
    localized_roles: dict[str, str] = Field(default_factory=dict)
    localized_education: list[EducationEntry] = Field(default_factory=list)
    localized_languages: list[LanguageEntry] = Field(default_factory=list)
    jd_rubric: JdRubric | None = None
    cover_letter_md: str = ""
    missing_keywords_honest_note: list[str] = Field(default_factory=list)
    ats_breakdown: AtsScoreBreakdown | None = None

    def effective_bullets(self, original_bullets: dict[str, str]) -> dict[str, str]:
        """Resolve {bullet_id: texto} preservando originais verbatim quando não há reescrita."""
        added_map = {added.id: added.text for added in self.added_bullets if added.id}
        if not self.selected_bullet_ids and not self.bullet_rewrites and not added_map:
            return dict(original_bullets)
        ordered_ids = list(dict.fromkeys([*self.selected_bullet_ids, *self.bullet_rewrites.keys(), *added_map.keys()]))
        resolved: dict[str, str] = {}
        for bullet_id in ordered_ids:
            if bullet_id in self.bullet_rewrites:
                resolved[bullet_id] = self.bullet_rewrites[bullet_id].text
            elif bullet_id in added_map:
                resolved[bullet_id] = added_map[bullet_id]
            elif bullet_id in original_bullets:
                resolved[bullet_id] = original_bullets[bullet_id]
        return resolved


class VerificationWarning(BaseModel):
    bullet_id: str
    warning_type: str
    details: str
    original_text: str = ""
    tailored_text: str = ""
