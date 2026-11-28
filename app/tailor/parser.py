import io
import json
import re

from pydantic import ValidationError
from pypdf import PdfReader

from app.core.config import Settings, settings as default_settings
from app.llm.client import extract_json_payload, post_chat_completion
from app.models.profile import ExperienceEntry, MasterProfile, ParsedResumeResult
from app.tailor.models import ProgressCallback

MAX_RESUME_PDF_PAGES = 2


class ResumeParseError(RuntimeError):
    def __init__(self, message: str, *, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code

    @classmethod
    def empty_text(cls) -> "ResumeParseError":
        return cls("Texto do currículo vazio.", status_code=400)

    @classmethod
    def missing_input(cls) -> "ResumeParseError":
        return cls("Envie um arquivo (.pdf, .md, .txt) ou cole o texto do currículo.", status_code=400)

    @classmethod
    def too_many_pages(cls, page_count: int) -> "ResumeParseError":
        return cls(
            f"O PDF enviado possui {page_count} páginas. O limite máximo permitido é de {MAX_RESUME_PDF_PAGES} páginas.",
            status_code=400,
        )

    @classmethod
    def llm_failed(cls, exc: Exception) -> "ResumeParseError":
        return cls(f"Falha ao consultar LLM para parse do currículo: {exc}", status_code=502)

    @classmethod
    def invalid_json(cls, details: str = "") -> "ResumeParseError":
        suffix = f" ({details})" if details else ""
        return cls(f"O LLM não retornou um JSON válido para o perfil.{suffix}", status_code=502)


def _sanitize_nulls(value: object) -> object:
    """Converte valores None em strings vazias ou listas para tolerar campos nulos do LLM."""
    if isinstance(value, dict):
        return {key: _sanitize_nulls(val) for key, val in value.items() if val is not None}
    if isinstance(value, list):
        return [_sanitize_nulls(item) for item in value if item is not None]
    return value


def extract_text_from_upload(filename: str, content_bytes: bytes) -> str:
    """Extrai texto de arquivos PDF, Markdown ou TXT enviados pela UI."""
    lower = (filename or "").lower()
    if lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(content_bytes))
        if len(reader.pages) > MAX_RESUME_PDF_PAGES:
            raise ResumeParseError.too_many_pages(len(reader.pages))
        pages = [page.extract_text() or "" for page in reader.pages]
        return "\n".join(pages).strip()
    return content_bytes.decode("utf-8", errors="replace").strip()


def _slugify(value: str) -> str:
    clean = re.sub(r"[^a-z0-9]+", "_", (value or "").lower()).strip("_")
    return clean[:24] or "item"


def _ensure_unique_experience_ids(
    entries: list[ExperienceEntry],
    prefix: str,
    seen_ids: set[str],
) -> None:
    """Garante IDs únicos e estáveis para entradas e bullets profissionais ou acadêmicos."""
    for entry_idx, entry in enumerate(entries, start=1):
        if not entry.id:
            entry.id = f"{prefix}_{_slugify(entry.company)}_{entry_idx}"
        for bullet_idx, bullet in enumerate(entry.bullets, start=1):
            candidate_id = bullet.id or f"{entry.id}_{bullet_idx}"
            while candidate_id in seen_ids:
                candidate_id = f"{candidate_id}_{bullet_idx}"
            bullet.id = candidate_id
            seen_ids.add(candidate_id)


def parse_resume_with_llm(
    resume_text: str,
    settings: Settings = default_settings,
    on_progress: ProgressCallback | None = None,
) -> ParsedResumeResult:
    """Usa o endpoint OpenAI-compatible para estruturar qualquer currículo em MasterProfile + queries/skills."""

    def _emit(stage: str, status: str, message: str) -> None:
        if on_progress is not None:
            on_progress(stage, status, message)

    cleaned = (resume_text or "").strip()
    if not cleaned:
        raise ResumeParseError.empty_text()

    system_prompt = (
        "You are an expert technical recruiter and resume parser. "
        "Convert the user's raw resume text into a strict JSON object matching this exact schema:\n"
        "{\n"
        '  "profile": {\n'
        '    "version": "v1",\n'
        '    "identity": {\n'
        '      "full_name": "...", "headline": "...", "email": "...", "phone": "...",\n'
        '      "location": "...", "linkedin_url": "...", "github_url": "...", "portfolio_url": "..."\n'
        "    },\n"
        '    "default_summary": "2-3 sentence professional summary",\n'
        '    "experiences": [\n'
        "      {\n"
        '        "id": "exp_company_slug",\n'
        '        "company": "...", "role": "...", "location": "...", "start_date": "...", "end_date": "...",\n'
        '        "bullets": [{"id": "exp_company_1", "text": "exact achievement bullet", "tags": ["python", "docker"]}]\n'
        "      }\n"
        "    ],\n"
        '    "academic_experiences": [\n'
        "      {\n"
        '        "id": "acad_university_slug",\n'
        '        "company": "University / Lab / Department", "role": "Teaching Assistant (Monitoria) / Research Assistant", "location": "...", "start_date": "...", "end_date": "...",\n'
        '        "bullets": [{"id": "acad_university_1", "text": "exact academic achievement or monitoria bullet", "tags": ["algorithms", "python"]}]\n'
        "      }\n"
        "    ],\n"
        '    "education": [{"institution": "...", "degree": "...", "location": "...", "start_date": "...", "end_date": "...", "highlights": ["..."]}],\n'
        '    "skill_groups": [{"category": "Backend", "skills": ["Python", "FastAPI"]}],\n'
        '    "languages": [{"language": "English", "proficiency": "Fluent"}],\n'
        '    "qa_vault": {"salary_expectation_brl": "", "salary_expectation_usd": "", "notice_period": "", "work_authorization": "", "english_level": ""}\n'
        "  },\n"
        '  "suggested_primary_skill": "Python",\n'
        '  "suggested_skills_map": {"python": "Python", "fastapi": "FastAPI"},\n'
        '  "suggested_scoring_rules": [\n'
        '    {"skills": ["Python"], "pontos": 30, "requer_todos": false},\n'
        '    {"skills": ["Django", "FastAPI"], "pontos": 25, "requer_todos": false}\n'
        "  ],\n"
        '  "suggested_queries_jobs": ["Python", "Python FastAPI", "Backend Python"],\n'
        '  "suggested_queries_ats": ["Python", "FastAPI", "PostgreSQL"],\n'
        '  "suggested_inhire_terms": ["python", "backend", "software engineer"]\n'
        "}\n"
        "Rules:\n"
        "- Preserve ALL factual dates, companies, metrics, and achievements from the resume without inventing anything.\n"
        "- Extract university teaching assistantships (monitorias), research labs, extension projects, and academic experiences into `academic_experiences` with unique IDs like acad_<org>_1 (do NOT omit them).\n"
        "- Assign unique deterministic bullet IDs like exp_<company>_1, exp_<company>_2, and acad_<org>_1.\n"
        "- Suggested scoring rules should total roughly 100 points across the candidate's core stack.\n"
        "- Return ONLY valid JSON."
    )

    payload = {
        "model": settings.llm_model_name,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"=== RAW RESUME ===\n{cleaned[:9000]}"},
        ],
        "temperature": 0.1,
        "max_tokens": 3500,
    }

    _emit("structuring_profile", "active", "Structuring experiences, skills & search queries via LLM")
    try:
        content = post_chat_completion(
            base_url=settings.llm_base_url,
            api_key=settings.llm_api_key,
            payload=payload,
            timeout=max(settings.llm_timeout, 60),
        )
    except Exception as exc:
        raise ResumeParseError.llm_failed(exc) from exc
    _emit("structuring_profile", "done", "Received structured profile response")

    _emit("validating_result", "active", "Validating schema & generating deterministic bullet IDs")
    parsed_dict = extract_json_payload(content)
    if not parsed_dict or "profile" not in parsed_dict:
        raise ResumeParseError.invalid_json()

    try:
        sanitized = _sanitize_nulls(parsed_dict)
        result = ParsedResumeResult.model_validate(sanitized)
    except ValidationError as exc:
        raise ResumeParseError.invalid_json(str(exc.errors()[0].get("msg", ""))) from exc

    # Garante IDs únicos e estáveis caso o LLM omita ou duplique
    seen_ids: set[str] = set()
    _ensure_unique_experience_ids(result.profile.experiences, "exp", seen_ids)
    _ensure_unique_experience_ids(result.profile.academic_experiences, "acad", seen_ids)
    _emit(
        "validating_result",
        "done",
        f"Validated {len(result.profile.experiences)} roles & {len(result.profile.skill_groups)} skill groups",
    )

    return result


def build_profile_summary_for_judge(profile: MasterProfile) -> str:
    """Retorna texto pronto para o LLM Judge se o perfil estiver preenchido."""
    return profile.to_llm_summary_text()


def dump_parsed_preview(result: ParsedResumeResult) -> str:
    return json.dumps(result.model_dump(mode="json"), indent=2, ensure_ascii=False)
