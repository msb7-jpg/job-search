from pathlib import Path
from urllib.parse import urlparse

from jinja2 import Environment, FileSystemLoader, select_autoescape
from pypdf import PdfReader

from app.core.config import DATA_DIR
from app.models.profile import ExperienceBullet, ExperienceEntry, MasterProfile, ProfileIdentity, ProjectEntry
from app.shared.pdf import render_html_to_pdf
from app.tailor.models import TailoredDiff, VerificationWarning
from app.tailor.scoring import MAX_RESUME_PAGES
from app.tailor.template_registry import (
    DEFAULT_RESUME_PAGE_SIZE,
    get_resume_template,
    resolve_page_size_css,
)

TEMPLATES_DIR = Path(__file__).resolve().parent / "templates"
RESUMES_DIR = DATA_DIR / "resumes"

_jinja_env = Environment(
    loader=FileSystemLoader(str(TEMPLATES_DIR)),
    autoescape=select_autoescape(["html", "xml"]),
)


def _format_url_label(raw_url: str) -> tuple[str, str]:
    """Formats a profile URL into a clean display label and normalized href."""
    cleaned = raw_url.strip()
    href = cleaned if cleaned.startswith(("http://", "https://")) else f"https://{cleaned}"
    parsed = urlparse(href)
    host = parsed.netloc.removeprefix("www.")
    path = parsed.path.rstrip("/")
    label = f"{host}{path}" if host else cleaned
    return label, href


def _build_contact_items(identity: ProfileIdentity) -> list[dict[str, str | None]]:
    """Builds structured contact entries (label + optional href) for resume templates."""
    items: list[dict[str, str | None]] = []
    if identity.phone:
        digits = "".join(ch for ch in identity.phone if ch.isdigit() or ch == "+")
        items.append({"label": identity.phone, "href": f"tel:{digits}" if digits else None})
    if identity.email:
        items.append({"label": identity.email, "href": f"mailto:{identity.email}"})
    if identity.location:
        items.append({"label": identity.location, "href": None})
    for raw_url in (identity.linkedin_url, identity.github_url, identity.portfolio_url):
        if raw_url:
            label, href = _format_url_label(raw_url)
            items.append({"label": label, "href": href})
    return items


def _select_entry_bullets(
    bullets: list[ExperienceBullet],
    diff: TailoredDiff,
    has_selection: bool,
    selected_set: set[str],
) -> list[str]:
    selected_bullets: list[str] = []
    for bullet in bullets:
        if bullet.id in diff.bullet_rewrites:
            selected_bullets.append(diff.bullet_rewrites[bullet.id].text)
        elif not has_selection or bullet.id in selected_set:
            selected_bullets.append(bullet.text)
    return selected_bullets


def _select_rendered_experiences(
    entries: list[ExperienceEntry],
    diff: TailoredDiff,
) -> list[dict[str, object]]:
    """Seleciona entradas e bullets (verbatim por padrão ou reescritos via bullet_rewrites) para o template HTML."""
    has_selection = bool(diff.selected_bullet_ids or diff.bullet_rewrites)
    selected_set = set(diff.selected_bullet_ids)
    rendered: list[dict[str, object]] = []
    for entry in entries:
        selected_bullets = _select_entry_bullets(entry.bullets, diff, has_selection, selected_set)
        if selected_bullets:
            rendered.append(
                {
                    "company": entry.company,
                    "role": entry.role,
                    "location": entry.location,
                    "start_date": entry.start_date,
                    "end_date": entry.end_date,
                    "bullets": selected_bullets,
                }
            )
    return rendered


def _select_rendered_projects(
    entries: list[ProjectEntry],
    diff: TailoredDiff,
) -> list[dict[str, object]]:
    """Seleciona projetos e seus bullets para o template HTML."""
    has_selection = bool(diff.selected_bullet_ids or diff.bullet_rewrites)
    selected_set = set(diff.selected_bullet_ids)
    rendered: list[dict[str, object]] = []
    for project in entries:
        selected_bullets = _select_entry_bullets(project.bullets, diff, has_selection, selected_set)
        if selected_bullets or not project.bullets:
            url_label, url_href = _format_url_label(project.url) if project.url else ("", "")
            rendered.append(
                {
                    "name": project.name,
                    "role": project.role,
                    "tech_stack": ", ".join(project.tech_stack),
                    "url_label": url_label,
                    "url_href": url_href,
                    "start_date": project.start_date,
                    "end_date": project.end_date,
                    "bullets": selected_bullets,
                }
            )
    return rendered


def render_tailored_resume_pdf(
    job_id: int,
    profile: MasterProfile,
    diff: TailoredDiff,
    output_dir: Path = RESUMES_DIR,
    template_id: str | None = None,
    page_size: str = DEFAULT_RESUME_PAGE_SIZE,
) -> tuple[Path, int, VerificationWarning | None]:
    """Renderiza o currículo em HTML ATS-safe -> Chromium PDF usando o template selecionado e valida até 2 páginas."""
    template_spec = get_resume_template(template_id)
    page_size_css = resolve_page_size_css(page_size)
    template = _jinja_env.get_template(template_spec.template_file)

    labels = (
        {
            "summary": "Resumo Profissional",
            "experience": "Experiência Profissional",
            "academic_experience": "Experiência Acadêmica & Monitorias",
            "projects": "Projetos",
            "skills": "Competências Técnicas",
            "education": "Formação Acadêmica",
            "languages": "Idiomas",
        }
        if diff.language == "pt"
        else {
            "summary": "Summary",
            "experience": "Experience",
            "academic_experience": "Academic Experience & Teaching",
            "projects": "Projects",
            "skills": "Technical Skills",
            "education": "Education",
            "languages": "Languages",
        }
    )

    rendered_experiences = _select_rendered_experiences(profile.experiences, diff)
    rendered_academic = _select_rendered_experiences(profile.academic_experiences, diff)
    rendered_projects = _select_rendered_projects(profile.projects, diff)
    contact_items = _build_contact_items(profile.identity)
    contact_parts = [
        part
        for part in [
            profile.identity.email,
            profile.identity.phone,
            profile.identity.location,
            profile.identity.linkedin_url,
            profile.identity.github_url,
            profile.identity.portfolio_url,
        ]
        if part
    ]

    html_content = template.render(
        language=diff.language,
        page_size_css=page_size_css,
        profile=profile,
        headline=diff.headline or profile.identity.headline,
        contact_line=" • ".join(contact_parts),
        contact_items=contact_items,
        summary=diff.tailored_summary or profile.default_summary,
        experiences=rendered_experiences,
        academic_experiences=rendered_academic,
        projects=rendered_projects,
        skill_groups=diff.selected_skill_groups or profile.skill_groups,
        labels=labels,
    )

    pdf_path = output_dir / f"resume_job_{job_id}.pdf"
    render_html_to_pdf(html_content, pdf_path)

    page_count = 0
    overflow_warning: VerificationWarning | None = None
    if pdf_path.exists() and pdf_path.stat().st_size > 0:
        reader = PdfReader(str(pdf_path))
        page_count = len(reader.pages)
        if page_count > MAX_RESUME_PAGES:
            overflow_warning = VerificationWarning(
                bullet_id="page_count",
                warning_type="overflow_pages",
                details=(
                    f"Overflow: {page_count} páginas geradas. Remova ou encurte bullets para caber em até {MAX_RESUME_PAGES} páginas."
                ),
            )

    return pdf_path, page_count, overflow_warning
