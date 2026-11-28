"""Structured JSON logging, correlation contextvars, and PII/secret redaction."""

import json
import logging
import re
import sys
import time
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar, Token
from typing import Any

request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)
run_id_var: ContextVar[str | None] = ContextVar("run_id", default=None)
stage_var: ContextVar[str | None] = ContextVar("stage", default=None)

_BEARER_RE = re.compile(r"(Bearer\s+)[A-Za-z0-9._~+/=-]{6,}", flags=re.IGNORECASE)
_SECRET_KV_RE = re.compile(
    r"((?:api[_-]?key|token|secret|password|authorization)\s*[:=]\s*['\"]?)([^\s,'\"&;]+)",
    flags=re.IGNORECASE,
)
_OPENAI_KEY_RE = re.compile(r"\bsk-[A-Za-z0-9_-]{12,}\b")
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,3}\)\s*|\b\d{2,3}[-.\s])\d{4,5}[-.\s]\d{4}\b")

_STRUCTURED_ATTRS = (
    "event",
    "request_id",
    "run_id",
    "stage",
    "duration_ms",
    "status",
    "status_code",
    "method",
    "path",
    "provider",
    "model",
    "prompt_tokens",
    "completion_tokens",
    "total_tokens",
)


def redact_sensitive_text(text: str) -> str:
    """Scrub API keys, Bearer tokens, emails, and phone numbers from text."""
    if not text:
        return text
    cleaned = _BEARER_RE.sub(r"\1[REDACTED]", text)
    cleaned = _SECRET_KV_RE.sub(r"\1[REDACTED]", cleaned)
    cleaned = _OPENAI_KEY_RE.sub("sk-[REDACTED]", cleaned)
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
    return _PHONE_RE.sub("[REDACTED_PHONE]", cleaned)


@contextmanager
def log_context(
    *,
    request_id: str | None = None,
    run_id: str | None = None,
    stage: str | None = None,
) -> Iterator[None]:
    """Bind correlation IDs and pipeline stage to the active execution context."""
    tokens: list[tuple[ContextVar[str | None], Token[str | None]]] = []
    if request_id is not None:
        tokens.append((request_id_var, request_id_var.set(request_id)))
    if run_id is not None:
        tokens.append((run_id_var, run_id_var.set(run_id)))
    if stage is not None:
        tokens.append((stage_var, stage_var.set(stage)))
    try:
        yield
    finally:
        for var, token in reversed(tokens):
            var.reset(token)


@contextmanager
def timed_stage(stage_name: str) -> Iterator[None]:
    """Bind stage name and emit a structured duration log on stage exit."""
    started = time.perf_counter()
    with log_context(stage=stage_name):
        yield
    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    logger.info(
        f"Stage {stage_name} completed ({duration_ms}ms)",
        extra={"event": "pipeline_stage", "stage": stage_name, "duration_ms": duration_ms},
    )


class SensitiveDataFilter(logging.Filter):
    """Logging filter that redacts secrets and contact PII before emission."""

    def filter(self, record: logging.LogRecord) -> bool:
        """Sanitize record message and arguments in place."""
        rendered = record.getMessage()
        record.msg = redact_sensitive_text(rendered)
        record.args = None
        return True


class StructuredFormatter(logging.Formatter):
    """Single-line JSON log formatter enriched with correlation context and extra fields."""

    def format(self, record: logging.LogRecord) -> str:
        """Serialize log record to a redacted single-line JSON string."""
        payload: dict[str, Any] = {
            "ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"),
            "level": record.levelname,
            "logger": record.name,
            "msg": redact_sensitive_text(record.getMessage()),
        }

        context_values = {
            "request_id": request_id_var.get(),
            "run_id": run_id_var.get(),
            "stage": stage_var.get(),
        }
        payload.update({key: value for key, value in context_values.items() if value is not None})

        for attr in _STRUCTURED_ATTRS:
            extra_val = getattr(record, attr, None)
            if extra_val is not None:
                payload[attr] = extra_val

        if record.exc_info:
            payload["exc"] = redact_sensitive_text(self.formatException(record.exc_info))

        return json.dumps(payload, ensure_ascii=False, default=str)


def setup_logger(name: str = "job_search", level: int = logging.INFO) -> logging.Logger:
    """Configure and return the shared structured application logger."""
    configured = logging.getLogger(name)
    if configured.handlers:
        return configured

    configured.setLevel(level)
    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setFormatter(StructuredFormatter())
    console_handler.addFilter(SensitiveDataFilter())
    configured.addHandler(console_handler)
    configured.propagate = False
    return configured


logger = setup_logger()
