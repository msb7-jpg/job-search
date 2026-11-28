"""OpenAI-compatible HTTP client, health check, telemetry, and JSON extraction utilities."""

import json
import re
import time
from typing import Any

import requests

from app.core.logging import logger

_THINK_BLOCK_RE = re.compile(r"<think>.*?</think>", flags=re.DOTALL)
_JSON_OBJECT_RE = re.compile(r"\{.*\}", flags=re.DOTALL)


def build_llm_headers(api_key: str) -> dict[str, str]:
    """Build standard JSON + optional Bearer authorization headers for LLM requests."""
    headers = {"Content-Type": "application/json"}
    if api_key and api_key != "not-needed":
        headers["Authorization"] = f"Bearer {api_key}"
    return headers


def check_llm_health(base_url: str, api_key: str = "not-needed", timeout: int = 3) -> tuple[bool, str | None]:
    """Check whether the OpenAI-compatible server responds on /models and return its first model ID."""
    models_url = f"{base_url.rstrip('/')}/models"
    headers = build_llm_headers(api_key)
    try:
        response = requests.get(models_url, headers=headers, timeout=timeout)
    except requests.RequestException as exc:
        logger.warning(
            f"LLM health check failed ({type(exc).__name__})",
            extra={"event": "llm_health", "status": "error"},
        )
        return False, None

    if response.status_code != 200:
        logger.warning(
            f"LLM health check returned HTTP {response.status_code}",
            extra={"event": "llm_health", "status": "error", "status_code": response.status_code},
        )
        return False, None

    try:
        data = response.json()
    except ValueError as exc:
        logger.warning(
            f"LLM health check returned invalid JSON ({type(exc).__name__})",
            extra={"event": "llm_health", "status": "error"},
        )
        return False, None

    models = data.get("data", [])
    if isinstance(models, list) and models:
        first_id = models[0].get("id")
        return True, str(first_id) if first_id else None
    return True, None


def extract_json_payload(raw_text: str) -> dict[str, Any]:
    """Strip reasoning blocks and markdown fences, then parse the first JSON object."""
    cleaned = _THINK_BLOCK_RE.sub("", raw_text).strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()

    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else {}
    except Exception as exc:
        match = _JSON_OBJECT_RE.search(cleaned)
        if match:
            try:
                parsed = json.loads(match.group(0))
                return parsed if isinstance(parsed, dict) else {}
            except Exception as fallback_exc:
                logger.debug(f"LLM JSON fallback extraction failed ({type(fallback_exc).__name__}, len={len(cleaned)})")
                return {}
        logger.debug(f"LLM JSON extraction failed ({type(exc).__name__}, len={len(cleaned)})")
    return {}


def _extract_usage_fields(data: dict[str, Any]) -> dict[str, int]:
    usage = data.get("usage")
    if not isinstance(usage, dict):
        return {}
    fields: dict[str, int] = {}
    for key in ("prompt_tokens", "completion_tokens", "total_tokens"):
        val = usage.get(key)
        if isinstance(val, int):
            fields[key] = val
    return fields


def post_chat_completion(
    *,
    base_url: str,
    api_key: str,
    payload: dict[str, Any],
    timeout: int,
) -> str:
    """POST a chat/completions request, log telemetry, and return the assistant message content."""
    url = f"{base_url.rstrip('/')}/chat/completions"
    model_name = str(payload.get("model") or "unknown")
    started = time.perf_counter()

    try:
        response = requests.post(
            url,
            headers=build_llm_headers(api_key),
            json=payload,
            timeout=timeout,
        )
        response.raise_for_status()
        data = response.json()
        content = str(data["choices"][0]["message"]["content"])
    except Exception as exc:
        duration_ms = round((time.perf_counter() - started) * 1000, 2)
        status_code = getattr(getattr(exc, "response", None), "status_code", None)
        logger.warning(
            f"LLM chat completion failed ({type(exc).__name__})",
            extra={
                "event": "llm_call",
                "model": model_name,
                "duration_ms": duration_ms,
                "status": "error",
                "status_code": status_code,
            },
        )
        raise

    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    resolved_model = str(data.get("model") or model_name)
    usage_fields = _extract_usage_fields(data)
    logger.info(
        f"LLM completion ok (model={resolved_model}, duration_ms={duration_ms})",
        extra={
            "event": "llm_call",
            "model": resolved_model,
            "duration_ms": duration_ms,
            "status": "ok",
            **usage_fields,
        },
    )
    return content
