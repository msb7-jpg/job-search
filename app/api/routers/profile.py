from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app.api.deps import get_settings, stream_worker_sse
from app.models.profile import (
    ExperienceBullet,
    MasterProfile,
    ParsedResumeResult,
    load_master_profile,
    save_master_profile,
)
from app.tailor.models import ProgressCallback
from app.tailor.parser import ResumeParseError, extract_text_from_upload, parse_resume_with_llm

router = APIRouter(prefix="/api/profile", tags=["profile"])


@router.get("", response_model=MasterProfile)
def api_get_profile() -> MasterProfile:
    return load_master_profile()


class AddProfileBulletRequest(BaseModel):
    entry_id: str = Field(max_length=80)
    bullet_id: str = Field(max_length=80)
    text: str = Field(min_length=1, max_length=500)
    tags: list[str] = Field(default_factory=list, max_length=20)


@router.put("", response_model=MasterProfile)
def api_update_profile(payload: MasterProfile) -> MasterProfile:
    return save_master_profile(payload)


@router.post("/bullets", response_model=MasterProfile)
def api_add_profile_bullet(payload: AddProfileBulletRequest) -> MasterProfile:
    profile = load_master_profile()
    target_entry = next(
        (entry for entry in (*profile.experiences, *profile.academic_experiences, *profile.projects) if entry.id == payload.entry_id),
        None,
    )
    if target_entry is None:
        raise HTTPException(status_code=404, detail=f"Entrada '{payload.entry_id}' não encontrada no MasterProfile.")

    clean_text = payload.text.strip()
    norm_text = " ".join(clean_text.lower().split())
    already_exists = any(
        bullet.id == payload.bullet_id or " ".join(bullet.text.lower().split()) == norm_text for bullet in target_entry.bullets
    )
    if not already_exists:
        target_entry.bullets.append(ExperienceBullet(id=payload.bullet_id, text=clean_text, tags=payload.tags))
        save_master_profile(profile)
    return profile


@router.post("/parse", response_model=ParsedResumeResult)
async def api_parse_resume(
    raw_text: Annotated[str | None, Form()] = None,
    file: Annotated[UploadFile | None, File()] = None,
) -> ParsedResumeResult:
    extracted = (raw_text or "").strip()
    try:
        if file is not None:
            content = await file.read()
            extracted = await run_in_threadpool(extract_text_from_upload, file.filename or "resume.txt", content)

        if not extracted:
            raise HTTPException(status_code=400, detail="Envie um arquivo (.pdf, .md, .txt) ou cole o texto do currículo.")

        return await run_in_threadpool(parse_resume_with_llm, extracted, get_settings())
    except ResumeParseError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post("/parse/stream")
async def api_parse_resume_stream(
    raw_text: Annotated[str | None, Form()] = None,
    file: Annotated[UploadFile | None, File()] = None,
) -> StreamingResponse:
    file_bytes: bytes | None = None
    filename = "resume.txt"
    if file is not None:
        file_bytes = await file.read()
        filename = file.filename or "resume.txt"

    initial_text = (raw_text or "").strip()
    settings = get_settings()

    def _worker(emit_stage: ProgressCallback) -> ParsedResumeResult:
        emit_stage(
            "extracting_text",
            "active",
            f"Extracting text from {filename}" if file_bytes is not None else "Reading pasted resume text",
        )
        extracted = extract_text_from_upload(filename, file_bytes) if file_bytes is not None else initial_text
        if not extracted:
            raise ResumeParseError.missing_input()
        emit_stage("extracting_text", "done", f"Extracted {len(extracted)} characters")
        return parse_resume_with_llm(extracted, settings, on_progress=emit_stage)

    return stream_worker_sse(_worker, lambda result, _emit: result.model_dump(mode="json"))
