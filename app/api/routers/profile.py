from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool

from app.api.deps import get_settings, stream_worker_sse
from app.models.profile import MasterProfile, ParsedResumeResult, load_master_profile, save_master_profile
from app.tailor.models import ProgressCallback
from app.tailor.parser import ResumeParseError, extract_text_from_upload, parse_resume_with_llm

router = APIRouter(prefix="/api/profile", tags=["profile"])


@router.get("", response_model=MasterProfile)
def api_get_profile() -> MasterProfile:
    return load_master_profile()


@router.put("", response_model=MasterProfile)
def api_update_profile(payload: MasterProfile) -> MasterProfile:
    return save_master_profile(payload)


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
