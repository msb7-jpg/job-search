"""Recruiter outreach tracking and LLM-assisted DM generation."""

from app.outreach.repository import get_job_for_outreach, save_outreach_dm, update_recruiter_info
from app.outreach.service import (
    CONNECTION_NOTE_MAX_CHARS,
    OutreachGenerationError,
    OutreachMessageType,
    extract_recruiter_name_from_url,
    generate_outreach_dm,
    validate_recruiter_linkedin_url,
)

__all__ = [
    "CONNECTION_NOTE_MAX_CHARS",
    "OutreachGenerationError",
    "OutreachMessageType",
    "extract_recruiter_name_from_url",
    "generate_outreach_dm",
    "get_job_for_outreach",
    "save_outreach_dm",
    "update_recruiter_info",
    "validate_recruiter_linkedin_url",
]
