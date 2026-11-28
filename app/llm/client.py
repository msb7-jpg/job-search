"""OpenAI-compatible HTTP client, health check, and JSON extraction utilities."""

import contextlib
import json
import re
from typing import Any

import requests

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
    with contextlib.suppress(Exception):
        response = requests.get(models_url, headers=headers, timeout=timeout)
        if response.status_code == 200:
            data = response.json()
            models = data.get("data", [])
            if isinstance(models, list) and models:
                first_id = models[0].get("id")
                return True, str(first_id) if first_id else None
            return True, None
    return False, None


def extract_json_payload(raw_text: str) -> dict[str, Any]:
    """Strip reasoning blocks and markdown fences, then parse the first JSON object."""
    cleaned = _THINK_BLOCK_RE.sub("", raw_text).strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()

    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        match = _JSON_OBJECT_RE.search(cleaned)
        if match:
            try:
                parsed = json.loads(match.group(0))
                return parsed if isinstance(parsed, dict) else {}
            except Exception:
                return {}
    return {}


def post_chat_completion(
    *,
    base_url: str,
    api_key: str,
    payload: dict[str, Any],
    timeout: int,
) -> str:
    """POST a chat/completions request and return the assistant message content string."""
    url = f"{base_url.rstrip('/')}/chat/completions"
    response = requests.post(
        url,
        headers=build_llm_headers(api_key),
        json=payload,
        timeout=timeout,
    )
    response.raise_for_status()
    data = response.json()
    return str(data["choices"][0]["message"]["content"])
