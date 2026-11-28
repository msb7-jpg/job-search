from typing import Literal

from pydantic import BaseModel

ResumePageSize = Literal["a4", "letter"]

DEFAULT_RESUME_TEMPLATE_ID = "jakes"
DEFAULT_RESUME_PAGE_SIZE: ResumePageSize = "a4"

PAGE_SIZE_CSS: dict[str, str] = {
    "a4": "A4",
    "letter": "letter",
}


class ResumeTemplateSpec(BaseModel):
    """Metadata describing a registered HTML-to-PDF resume template."""

    id: str
    name: str
    description: str
    template_file: str
    is_default: bool = False


RESUME_TEMPLATES: dict[str, ResumeTemplateSpec] = {
    "jakes": ResumeTemplateSpec(
        id="jakes",
        name="Jake's Resume",
        description="Classic LaTeX-inspired monochrome ATS layout with serif typography and compact density.",
        template_file="jakes.html.j2",
        is_default=True,
    ),
    "modern": ResumeTemplateSpec(
        id="modern",
        name="Modern Emerald",
        description="Clean sans-serif layout with subtle emerald accents and clear section dividers.",
        template_file="modern.html.j2",
        is_default=False,
    ),
}


def list_resume_templates() -> list[ResumeTemplateSpec]:
    """Returns all registered resume templates in display order (default first)."""
    return list(RESUME_TEMPLATES.values())


def get_resume_template(template_id: str | None = None) -> ResumeTemplateSpec:
    """Resolves a template specification by ID, defaulting to Jake's Resume when omitted."""
    resolved_id = (template_id or "").strip().lower() or DEFAULT_RESUME_TEMPLATE_ID
    spec = RESUME_TEMPLATES.get(resolved_id)
    if spec is None:
        valid_ids = ", ".join(RESUME_TEMPLATES.keys())
        msg = f"Template de currículo inválido '{template_id}'. Opções válidas: {valid_ids}."
        raise ValueError(msg)
    return spec


def resolve_page_size_css(page_size: str | None = None) -> str:
    """Resolves a configured page size ('a4' | 'letter') to its CSS @page size keyword."""
    normalized = (page_size or DEFAULT_RESUME_PAGE_SIZE).strip().lower()
    css_value = PAGE_SIZE_CSS.get(normalized)
    if css_value is None:
        valid_sizes = ", ".join(PAGE_SIZE_CSS.keys())
        msg = f"Tamanho de página inválido '{page_size}'. Opções válidas: {valid_sizes}."
        raise ValueError(msg)
    return css_value
