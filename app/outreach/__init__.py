"""Recruiter outreach tracking and LLM-assisted DM generation."""

from app.outreach.repository import get_job_for_outreach, save_outreach_dm, update_recruiter_info
from app.outreach.service import OutreachGenerationError, generate_outreach_dm

__all__ = [
    "OutreachGenerationError",
    "generate_outreach_dm",
    "get_job_for_outreach",
    "save_outreach_dm",
    "update_recruiter_info",
]
