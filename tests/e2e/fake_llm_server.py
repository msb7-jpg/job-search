"""Deterministic local OpenAI-compatible HTTP server for E2E Record & Replay."""

from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any


def build_default_fixtures() -> dict[str, Any]:
    """Return deterministic, schema-valid LLM payloads for all 4 system prompts."""
    return {
        "judge": {
            "aprovado": True,
            "score_llm": 91,
            "nivel_detectado": "Júnior",
            "anos_experiencia_exigidos": 1,
            "remoto_viavel_brasil": True,
            "justificativa": "Vaga júnior 100% remota compatível com Python, FastAPI e React.",
        },
        "tailor": {
            "language": "en",
            "headline": "Junior Full-Stack Software Engineer (Python / React)",
            "tailored_summary": (
                "Software Engineer with hands-on experience building FastAPI backends, PostgreSQL schemas, "
                "and React + TypeScript dashboards."
            ),
            "selected_skill_groups": [
                {"category": "Backend", "skills": ["Python", "FastAPI", "PostgreSQL"]},
                {"category": "Frontend", "skills": ["React", "TypeScript"]},
            ],
            "selected_bullet_ids": ["exp_acme_1", "acad_ufpe_1"],
            "bullet_rewrites": {},
            "jd_rubric": {
                "ats_keywords": ["Python", "FastAPI", "React", "TypeScript", "PostgreSQL"],
                "required_skills": ["Python", "FastAPI", "React"],
                "responsibilities": [
                    {"topic": "Build backend APIs", "evidence_bullet_ids": ["exp_acme_1"]},
                ],
                "qualifications": [
                    {"requirement": "Junior Python and React experience", "met": True},
                ],
            },
            "cover_letter_md": (
                "Dear Hiring Team,\n\n"
                "I am excited to apply for this Junior Software Engineer role. My background in Python, "
                "FastAPI, and React aligns directly with your stack.\n\n"
                "Best regards,\nE2E Candidate"
            ),
            "missing_keywords_honest_note": ["Kubernetes"],
        },
        "parse": {
            "profile": {
                "identity": {
                    "full_name": "Ana Silva E2E",
                    "email": "ana.e2e@example.com",
                    "phone": "+55 81 99999-0000",
                    "location": "Recife, PE, Brazil",
                    "linkedin_url": "https://linkedin.com/in/ana-e2e",
                    "github_url": "https://github.com/ana-e2e",
                    "portfolio_url": "",
                },
                "default_summary": "Full-Stack Engineer experienced in Python, FastAPI, and TypeScript.",
                "experiences": [
                    {
                        "id": "exp_porto",
                        "company": "Porto Tech",
                        "role": "Junior Software Engineer",
                        "location": "Remote",
                        "start_date": "2024-01",
                        "end_date": "Present",
                        "bullets": [
                            {
                                "id": "exp_porto_1",
                                "text": "Built REST APIs with FastAPI and SQLite serving 5k daily requests.",
                                "tags": ["python", "fastapi", "sqlite"],
                            }
                        ],
                    }
                ],
                "academic_experiences": [
                    {
                        "id": "acad_ufpe",
                        "company": "UFPE",
                        "role": "Teaching Assistant",
                        "location": "Recife, PE",
                        "start_date": "2023-03",
                        "end_date": "2023-12",
                        "bullets": [
                            {
                                "id": "acad_ufpe_1",
                                "text": "Mentored 40 students in Python data structures and algorithms.",
                                "tags": ["python", "algorithms"],
                            }
                        ],
                    }
                ],
                "projects": [
                    {
                        "id": "proj_job_tracker",
                        "name": "Job Tracker CLI",
                        "role": "Creator",
                        "tech_stack": ["Python", "FastAPI", "SQLite"],
                        "url": "https://github.com/anasilva/job-tracker",
                        "start_date": "2024-02",
                        "end_date": "2024-05",
                        "bullets": [
                            {
                                "id": "proj_job_tracker_1",
                                "text": "Automated ATS job ingestion and deduplication across 5 boards.",
                                "tags": ["python", "fastapi"],
                            }
                        ],
                    }
                ],
                "education": [
                    {
                        "institution": "UFPE",
                        "degree": "B.Sc. Computer Science",
                        "location": "Recife, PE",
                        "start_date": "2021",
                        "end_date": "2025",
                        "highlights": [],
                    }
                ],
                "skill_groups": [
                    {"category": "Backend", "skills": ["Python", "FastAPI"]},
                    {"category": "Frontend", "skills": ["React", "TypeScript"]},
                ],
                "languages": [{"language": "Portuguese", "proficiency": "Native"}],
                "qa_vault": {
                    "salary_expectation_brl": "6000",
                    "salary_expectation_usd": "",
                    "notice_period": "Immediate",
                    "work_authorization": "Brazil",
                    "english_level": "Advanced",
                },
            },
            "suggested_primary_skill": "Python",
            "suggested_skills_map": {"python": "Python", "fastapi": "FastAPI", "react": "React"},
            "suggested_scoring_rules": [
                {"skills": ["Python"], "pontos": 50, "requer_todos": False},
                {"skills": ["FastAPI", "React"], "pontos": 50, "requer_todos": False},
            ],
            "suggested_queries_jobs": ["Python Junior E2E", "FastAPI Remote"],
            "suggested_queries_ats": ["Python", "FastAPI"],
            "suggested_inhire_terms": ["python", "fastapi"],
        },
        "outreach_dm": (
            "Hi Maria! I saw the Backend Python Engineer opening at OutreachLabs and would love to connect. "
            "I have built FastAPI and React services and am excited about your engineering team."
        ),
        "outreach_connection": (
            "Hi Maria! Excited about the Backend Python Engineer role at OutreachLabs — "
            "I build FastAPI and React services and would love to connect."
        ),
        "cover_letter_standard": (
            "Dear TailorWorks Hiring Team,\n\n"
            "I am excited to apply for the Junior Full-Stack Engineer role. My hands-on experience building "
            "FastAPI services, SQL schemas, and TypeScript/React interfaces aligns directly with your team.\n\n"
            "Best regards,\nE2E Candidate"
        ),
        "cover_letter_short": (
            "Excited about the Junior Full-Stack Engineer role at TailorWorks! I bring hands-on Python, FastAPI, "
            "PostgreSQL, and TypeScript/React experience delivering production APIs and clean web interfaces."
        ),
        "cover_letter_email": {
            "subject": "Application: Backend Engineer (Júnior) — E2E Candidate",
            "body": (
                "Hi Nexus team,\n\n"
                "I am applying for the Backend Engineer (Júnior) role. I bring hands-on Python, FastAPI, and PostgreSQL "
                "experience and have attached my tailored resume.\n\n"
                "Best regards,\nE2E Candidate\nana.e2e@example.com"
            ),
        },
        "clip_extract": {
            "title": "Backend Engineer (Júnior)",
            "company": "Nexus",
            "location": "Brasil / América Latina",
            "work_model": "Remoto",
            "seniority": "Júnior",
            "application_email": "hiring@nexus.ai",
            "compensation_summary": "USD · 12-month contract",
            "required_skills": ["Python", "PostgreSQL", "Rust"],
            "description_md": "International Backend Engineer role at Nexus working with Python and PostgreSQL.",
        },
        "clip_advisory": {
            "score_llm": 86,
            "reasoning": "Strong Python and PostgreSQL alignment; Rust is an optional stretch skill.",
            "matched_skills": ["Python", "PostgreSQL"],
            "missing_skills": ["Rust"],
        },
    }


class FakeLlmState:
    """Thread-safe state holding recorded LLM requests and active fixtures."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.requests: list[dict[str, Any]] = []
        self.fixtures: dict[str, Any] = build_default_fixtures()

    def reset(self) -> None:
        with self.lock:
            self.requests.clear()
            self.fixtures = build_default_fixtures()

    def record(self, payload: dict[str, Any]) -> str:
        messages = payload.get("messages") or []
        system_msg = str(messages[0].get("content", "")) if messages else ""
        matchers: tuple[tuple[str, str, bool], ...] = (
            ("avaliador técnico rigoroso", "judge", True),
            ("resume tailoring assistant", "tailor", True),
            ("suggested_primary_skill", "parse", True),
            ("ultra-concise job application note", "cover_letter_short", False),
            ("writing a sharp, authentic cover letter", "cover_letter_standard", False),
            ("ready-to-send job application email", "cover_letter_email", True),
            ("extract structured metadata from raw job posting text", "clip_extract", True),
            ("ADVISORY ONLY", "clip_advisory", True),
            ("Connection Request", "outreach_connection", False),
            ("LinkedIn DM", "outreach_dm", False),
        )
        with self.lock:
            self.requests.append(payload)
            for needle, key, as_json in matchers:
                if needle in system_msg:
                    value = self.fixtures[key]
                    return json.dumps(value, ensure_ascii=False) if as_json else str(value)
            return json.dumps({"status": "ok"})


def start_fake_llm_server(host: str = "127.0.0.1", port: int = 18765) -> tuple[ThreadingHTTPServer, FakeLlmState]:
    """Start the fake OpenAI-compatible HTTP server in a daemon thread."""
    state = FakeLlmState()

    class _Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *args: Any) -> None:
            _ = (fmt, args)

        def _send_json(self, status_code: int, body: dict[str, Any]) -> None:
            encoded = json.dumps(body, ensure_ascii=False).encode("utf-8")
            self.send_response(status_code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(encoded)))
            self.end_headers()
            self.wfile.write(encoded)

        def do_GET(self) -> None:
            if self.path.rstrip("/").endswith("/models"):
                self._send_json(200, {"data": [{"id": "fake-e2e-model"}]})
                return
            self._send_json(404, {"error": "not found"})

        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            payload = json.loads(raw.decode("utf-8"))
            content = state.record(payload)
            self._send_json(
                200,
                {
                    "id": "chatcmpl-e2e",
                    "object": "chat.completion",
                    "choices": [{"index": 0, "message": {"role": "assistant", "content": content}}],
                },
            )

    server = ThreadingHTTPServer((host, port), _Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, state
