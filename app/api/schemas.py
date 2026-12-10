from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class SiblingJobSchema(BaseModel):
    id: int
    provider: str
    title: str
    company: str
    location: str = ""
    url: str


class JobEvaluationSchema(BaseModel):
    layer1_score: int
    matched_skills: list[str]
    missing_skills: list[str]
    llm_status: str
    llm_approved: bool
    llm_score: int
    llm_reasoning: str
    discard_layer: str | None = None
    discard_reason: str | None = None


class ApplicationSchema(BaseModel):
    status: str
    notes: str
    recruiter_linkedin_url: str = ""
    recruiter_connected: bool = False
    outreach_dm_md: str = ""
    outreach_connection_md: str = ""
    applied_at: datetime | None = None
    updated_at: datetime


class JobSummarySchema(BaseModel):
    id: int
    url_hash: str
    canonical_key: str
    provider: str
    title: str
    company: str
    location: str
    work_model: str
    seniority: str
    url: str
    application_email: str = ""
    compensation_summary: str = ""
    posted_at: str
    first_seen_at: datetime
    last_seen_at: datetime
    evaluation: JobEvaluationSchema | None = None
    application: ApplicationSchema | None = None
    has_tailored_resume: bool = False


class ResumeTemplateInfoSchema(BaseModel):
    id: str
    name: str
    description: str
    is_default: bool = False


class TailoredResumeSummarySchema(BaseModel):
    id: int
    base_profile_version: str
    template_id: str = "jakes"
    diff: dict
    cover_letter_md: str
    email_subject: str = ""
    email_body_md: str = ""
    qa_answers: dict
    pdf_path: str | None = None
    verification_warnings: list[dict]
    created_at: datetime


class JobDetailSchema(JobSummarySchema):
    description_md: str
    siblings: list[SiblingJobSchema] = Field(default_factory=list)
    tailored_resume: TailoredResumeSummarySchema | None = None


class JobListResponse(BaseModel):
    items: list[JobSummarySchema]
    total: int
    limit: int
    offset: int


class UpdateJobStatusRequest(BaseModel):
    status: str
    notes: str | None = None


class ClipJobPreviewResponse(BaseModel):
    title: str
    company: str
    location: str
    work_model: str
    seniority: str
    url: str = ""
    application_email: str = ""
    compensation_summary: str = ""
    description_md: str
    layer1_score: int = 0
    llm_score: int = 0
    llm_status: str = "APPROVED"
    llm_approved: bool = True
    llm_reasoning: str = ""
    matched_skills: list[str] = Field(default_factory=list)
    missing_skills: list[str] = Field(default_factory=list)


class ClipJobRequest(BaseModel):
    url: str = Field(default="", max_length=2000)
    raw_text: str = Field(min_length=20, max_length=50_000)
    raw_html: str = Field(default="", max_length=250_000)
    source: Literal["web", "extension"] = "extension"
    initial_status: Literal["NEW", "SAVED"] = "NEW"
    pre_extracted: ClipJobPreviewResponse | None = None


class ClipJobResponse(BaseModel):
    job_id: int
    created: bool
    title: str
    company: str
    location: str
    work_model: str
    seniority: str
    url: str
    application_email: str = ""
    compensation_summary: str = ""
    application_status: str
    llm_status: str
    layer1_score: int = 0
    llm_score: int = 0
    llm_reasoning: str = ""
    matched_skills: list[str] = Field(default_factory=list)
    missing_skills: list[str] = Field(default_factory=list)


class TriggerRunRequest(BaseModel):
    providers: list[str] | None = None
    use_proxy: bool = True
    use_llm: bool = True


class ScrapeRunLogsResponse(BaseModel):
    id: int
    status: str
    logs: list[str]
    error_log: str = ""


class ScrapeRunSchema(BaseModel):
    id: int
    started_at: datetime
    finished_at: datetime | None = None
    status: str
    providers: list[str]
    total_fetched: int
    total_new: int
    total_approved: int
    total_rejected: int
    error_log: str


class RunConfigSnapshotSchema(BaseModel):
    providers_selected: list[str] = Field(default_factory=list)
    use_proxy: bool | None = None
    use_llm: bool | None = None
    senioridade_filtro: str = ""
    apenas_remoto: bool | None = None
    threshold_minimo_match: int | None = None
    max_anos_experiencia: int | None = None
    filtro_tempo: str = ""
    localizacoes_linkedin: list[str] = Field(default_factory=list)
    queries_jobs: list[str] = Field(default_factory=list)
    queries_ats: list[str] = Field(default_factory=list)
    termos_cargo_inhire: list[str] = Field(default_factory=list)


class RunQueryStatSchema(BaseModel):
    target: str
    provider: str
    query_text: str
    location: str
    jobs_found: int
    status: str


class RunProviderStatSchema(BaseModel):
    provider: str
    total_new: int
    approved: int
    llm_rejected: int
    c1_skipped: int
    pending: int


class ScrapeRunDetailResponse(ScrapeRunSchema):
    config_snapshot: RunConfigSnapshotSchema
    query_stats: list[RunQueryStatSchema]
    provider_stats: list[RunProviderStatSchema]


class RunsOverviewResponse(BaseModel):
    runs: list[ScrapeRunSchema]
    pending_llm_count: int
    available_providers: list[str]
    is_running: bool
    active_run_id: str | None = None


class BlacklistCompanyRequest(BaseModel):
    company_name: str
    ignore_existing: bool = True


class BlacklistCompanyResponse(BaseModel):
    blacklisted_companies: list[str]
    ignored_jobs_count: int


class DeleteRunResponse(BaseModel):
    id: int
    deleted_jobs: int
    preserved_jobs: int


class UpdateRecruiterRequest(BaseModel):
    recruiter_linkedin_url: str | None = None
    recruiter_connected: bool | None = None
    outreach_dm_md: str | None = None
    outreach_connection_md: str | None = None


class GenerateOutreachDmRequest(BaseModel):
    message_type: Literal["dm", "connection"] = "dm"
    recruiter_linkedin_url: str | None = None
    custom_instructions: str = Field(default="", max_length=500)


class GenerateOutreachDmResponse(BaseModel):
    job_id: int
    message_type: Literal["dm", "connection"] = "dm"
    outreach_dm_md: str
    outreach_connection_md: str = ""
    recruiter_linkedin_url: str = ""
    recruiter_name: str | None = None


class ProbeQueryRequest(BaseModel):
    target: Literal["jobs", "ats", "inhire"]
    query: str
    use_proxy: bool = True


class ProbeQuerySampleSchema(BaseModel):
    title: str
    company: str
    location: str
    url: str


class ProbeQueryResponse(BaseModel):
    target: Literal["jobs", "ats", "inhire"]
    provider: str
    query: str
    count: int
    is_truncated: bool
    latency_ms: int
    cooldown_seconds: int
    samples: list[ProbeQuerySampleSchema]


class QueryStatItemSchema(BaseModel):
    target: Literal["jobs", "ats", "inhire"]
    query_text: str
    avg_found: float
    total_found: int
    run_count: int


class QueryStatsResponse(BaseModel):
    stats: list[QueryStatItemSchema]
