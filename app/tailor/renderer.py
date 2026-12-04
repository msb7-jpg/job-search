from pathlib import Path
from urllib.parse import urlparse

from jinja2 import Environment, FileSystemLoader, select_autoescape
from pypdf import PdfReader

from app.core.config import DATA_DIR
from app.models.profile import ExperienceBullet, ExperienceEntry, MasterProfile, ProfileIdentity, ProjectEntry
from app.shared.pdf import render_html_to_pdf
from app.tailor.localization import (
    localize_date,
    localize_education_entries,
    localize_languages,
    localize_location,
    localize_role,
)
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


def _build_contact_rows(identity: ProfileIdentity, language: str) -> list[list[dict[str, str | None]]]:
    """Builds 1-2 balanced contact rows so separators never dangle at wrapped line ends."""
    primary_row: list[dict[str, str | None]] = []
    links_row: list[dict[str, str | None]] = []
    if identity.phone:
        digits = "".join(ch for ch in identity.phone if ch.isdigit() or ch == "+")
        primary_row.append({"label": identity.phone, "href": f"tel:{digits}" if digits else None})
    if identity.email:
        primary_row.append({"label": identity.email, "href": f"mailto:{identity.email}"})
    if identity.location:
        primary_row.append({"label": localize_location(identity.location, language), "href": None})
    for raw_url in (identity.linkedin_url, identity.github_url, identity.portfolio_url):
        if raw_url:
            label, href = _format_url_label(raw_url)
            links_row.append({"label": label, "href": href})
    return [row for row in (primary_row, links_row) if row]


def _select_entry_bullets(
    entry_id: str,
    bullets: list[ExperienceBullet],
    diff: TailoredDiff,
    has_selection: bool,
    selected_set: set[str],
) -> list[str]:
    rank_map = {bullet_id: idx for idx, bullet_id in enumerate(diff.selected_bullet_ids)}
    ranked: list[tuple[int, int, str]] = []
    for orig_idx, bullet in enumerate(bullets):
        if bullet.id in diff.bullet_rewrites:
            text = diff.bullet_rewrites[bullet.id].text
        elif not has_selection or bullet.id in selected_set:
            text = bullet.text
        else:
            continue
        rank = rank_map.get(bullet.id, len(rank_map) + orig_idx)
        ranked.append((rank, orig_idx, text))
    for added_idx, added in enumerate(diff.added_bullets):
        if added.entry_id != entry_id:
            continue
        text = diff.bullet_rewrites[added.id].text if added.id in diff.bullet_rewrites else added.text
        rank = rank_map.get(added.id, len(rank_map) + len(bullets) + added_idx)
        ranked.append((rank, len(bullets) + added_idx, text))
    ranked.sort(key=lambda item: (item[0], item[1]))
    return [text for _, _, text in ranked]


def _select_rendered_experiences(
    entries: list[ExperienceEntry],
    diff: TailoredDiff,
) -> list[dict[str, object]]:
    """Seleciona entradas e bullets (preservando ordem de relevância e localização PT/EN) para o template HTML."""
    has_selection = bool(diff.selected_bullet_ids or diff.bullet_rewrites)
    selected_set = set(diff.selected_bullet_ids)
    rendered: list[dict[str, object]] = []
    for entry in entries:
        selected_bullets = _select_entry_bullets(entry.id, entry.bullets, diff, has_selection, selected_set)
        if selected_bullets:
            rendered.append(
                {
                    "company": entry.company,
                    "role": localize_role(entry.role, diff.language, diff.localized_roles.get(entry.id)),
                    "location": localize_location(entry.location, diff.language),
                    "start_date": localize_date(entry.start_date, diff.language),
                    "end_date": localize_date(entry.end_date, diff.language),
                    "bullets": selected_bullets,
                }
            )
    return rendered


def _select_rendered_projects(
    entries: list[ProjectEntry],
    diff: TailoredDiff,
) -> list[dict[str, object]]:
    """Seleciona projetos e seus bullets (preservando ordem de relevância e localização PT/EN) para o template HTML."""
    has_selection = bool(diff.selected_bullet_ids or diff.bullet_rewrites)
    selected_set = set(diff.selected_bullet_ids)
    rendered: list[dict[str, object]] = []
    for project in entries:
        selected_bullets = _select_entry_bullets(project.id, project.bullets, diff, has_selection, selected_set)
        if selected_bullets or not project.bullets:
            url_label, url_href = _format_url_label(project.url) if project.url else ("", "")
            rendered.append(
                {
                    "name": project.name,
                    "role": localize_role(project.role, diff.language, diff.localized_roles.get(project.id)),
                    "tech_stack": ", ".join(project.tech_stack),
                    "url_label": url_label,
                    "url_href": url_href,
                    "start_date": localize_date(project.start_date, diff.language),
                    "end_date": localize_date(project.end_date, diff.language),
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
    rendered_education = localize_education_entries(profile.education, diff.localized_education, diff.language)
    rendered_languages = localize_languages(profile.languages, diff.localized_languages, diff.language)
    contact_rows = _build_contact_rows(profile.identity, diff.language)
    contact_items = [item for row in contact_rows for item in row]
    contact_parts = [
        part
        for part in [
            profile.identity.email,
            profile.identity.phone,
            localize_location(profile.identity.location, diff.language),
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
        contact_rows=contact_rows,
        summary=diff.tailored_summary or profile.default_summary,
        experiences=rendered_experiences,
        academic_experiences=rendered_academic,
        projects=rendered_projects,
        education=rendered_education,
        languages=rendered_languages,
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
