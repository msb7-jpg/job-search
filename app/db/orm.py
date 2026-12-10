"""SQLAlchemy 2.0 ORM models for job-search persistence."""

from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utcnow() -> datetime:
    """Return current UTC timestamp with timezone info."""
    return datetime.now(UTC)


class Base(DeclarativeBase):
    """Declarative base for all ORM tables."""


class JobRow(Base):
    """Scraped job listing persisted with deduplication keys."""

    __tablename__ = "jobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    url_hash: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    canonical_key: Mapped[str] = mapped_column(String(16), index=True)
    external_id: Mapped[str] = mapped_column(String(128))
    provider: Mapped[str] = mapped_column(String(64), index=True)
    title: Mapped[str] = mapped_column(String(255))
    company: Mapped[str] = mapped_column(String(255))
    location: Mapped[str] = mapped_column(String(255))
    work_model: Mapped[str] = mapped_column(String(64))
    seniority: Mapped[str] = mapped_column(String(64))
    url: Mapped[str] = mapped_column(Text)
    description_md: Mapped[str] = mapped_column(Text, default="")
    application_email: Mapped[str] = mapped_column(String(255), default="")
    compensation_summary: Mapped[str] = mapped_column(String(255), default="")
    posted_at: Mapped[str] = mapped_column(String(64), default="Recente")
    first_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    scrape_run_id: Mapped[int | None] = mapped_column(ForeignKey("scrape_runs.id", ondelete="SET NULL"), nullable=True, index=True)

    evaluation: Mapped["JobEvaluationRow | None"] = relationship(
        back_populates="job",
        uselist=False,
        cascade="all, delete-orphan",
    )
    application: Mapped["ApplicationRow | None"] = relationship(
        back_populates="job",
        uselist=False,
        cascade="all, delete-orphan",
    )


class JobEvaluationRow(Base):
    """Layer 1 keyword score and Layer 2 LLM Judge evaluation for a job."""

    __tablename__ = "job_evaluations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), unique=True, index=True)
    layer1_score: Mapped[int] = mapped_column(Integer, default=0, index=True)
    matched_skills_json: Mapped[str] = mapped_column(Text, default="[]")
    missing_skills_json: Mapped[str] = mapped_column(Text, default="[]")
    llm_status: Mapped[str] = mapped_column(String(32), default="PENDING", index=True)
    llm_approved: Mapped[bool] = mapped_column(Boolean, default=False)
    llm_score: Mapped[int] = mapped_column(Integer, default=0, index=True)
    llm_reasoning: Mapped[str] = mapped_column(Text, default="")
    discard_layer: Mapped[str | None] = mapped_column(String(128), nullable=True)
    discard_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    evaluated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    job: Mapped[JobRow] = relationship(back_populates="evaluation")


class ApplicationRow(Base):
    """Candidate application workflow state, notes, and recruiter outreach."""

    __tablename__ = "applications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), unique=True, index=True)
    status: Mapped[str] = mapped_column(String(32), default="NEW", index=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    recruiter_linkedin_url: Mapped[str] = mapped_column(Text, default="")
    recruiter_connected: Mapped[bool] = mapped_column(Boolean, default=False)
    outreach_dm_md: Mapped[str] = mapped_column(Text, default="")
    outreach_connection_md: Mapped[str] = mapped_column(Text, default="")
    applied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    job: Mapped[JobRow] = relationship(back_populates="application")


class TailoredResumeRow(Base):
    """Tailored resume diff, cover letter, PDF path, and verification warnings."""

    __tablename__ = "tailored_resumes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), index=True)
    base_profile_version: Mapped[str] = mapped_column(String(64), default="v1")
    template_id: Mapped[str] = mapped_column(String(64), default="jakes")
    diff_json: Mapped[str] = mapped_column(Text, default="{}")
    cover_letter_md: Mapped[str] = mapped_column(Text, default="")
    email_subject: Mapped[str] = mapped_column(String(255), default="")
    email_body_md: Mapped[str] = mapped_column(Text, default="")
    qa_answers_json: Mapped[str] = mapped_column(Text, default="{}")
    pdf_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    verification_warnings_json: Mapped[str] = mapped_column(Text, default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ScrapeRunRow(Base):
    """Execution telemetry and persisted logs for a pipeline run."""

    __tablename__ = "scrape_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="RUNNING")
    providers_json: Mapped[str] = mapped_column(Text, default="[]")
    total_fetched: Mapped[int] = mapped_column(Integer, default=0)
    total_new: Mapped[int] = mapped_column(Integer, default=0)
    total_approved: Mapped[int] = mapped_column(Integer, default=0)
    total_rejected: Mapped[int] = mapped_column(Integer, default=0)
    error_log: Mapped[str] = mapped_column(Text, default="")
    logs_text: Mapped[str] = mapped_column(Text, default="")
    config_snapshot_json: Mapped[str] = mapped_column(Text, default="{}")


class ScrapeQueryStatRow(Base):
    """Per-query job yield telemetry recorded during a scrape run."""

    __tablename__ = "scrape_query_stats"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scrape_run_id: Mapped[int] = mapped_column(ForeignKey("scrape_runs.id", ondelete="CASCADE"), index=True)
    target: Mapped[str] = mapped_column(String(32), index=True)
    provider: Mapped[str] = mapped_column(String(64), default="")
    query_text: Mapped[str] = mapped_column(String(255), index=True)
    location: Mapped[str] = mapped_column(String(128), default="")
    jobs_found: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(32), default="OK")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
