"""
app/services/llm.py
Groq API client — async, with tenacity retry.
Single source of truth for all LLM calls in the AI service.
"""
from __future__ import annotations

import json
import re
import logging
from typing import Any, TypeVar

from groq import AsyncGroq
from tenacity import (
    retry,
    stop_after_attempt,
    wait_exponential,
    retry_if_exception_type,
)

from app.config import settings

logger = logging.getLogger(__name__)

# ── Client singleton ──────────────────────────────────────────────────────────
_client: AsyncGroq | None = None


def get_client() -> AsyncGroq:
    global _client
    if _client is None:
        _client = AsyncGroq(api_key=settings.groq_api_key)
    return _client


# ── Retry decorator ───────────────────────────────────────────────────────────
def groq_retry(func):
    """Retry on Groq rate-limit or transient errors (3 attempts, exponential backoff)."""
    return retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=2, max=10),
        retry=retry_if_exception_type(Exception),
        reraise=True,
    )(func)


# ── Core helpers ──────────────────────────────────────────────────────────────

Message = dict[str, str]  # {"role": ..., "content": ...}


@groq_retry
async def chat_completion(
    messages: list[Message],
    model:       str   = None,
    temperature: float = 0.4,
    max_tokens:  int   = 4096,
) -> str:
    """Raw chat completion — returns the text content string."""
    client = get_client()
    chosen_model = model or settings.groq_model

    logger.debug("Groq request: model=%s, messages=%d", chosen_model, len(messages))

    response = await client.chat.completions.create(
        model=chosen_model,
        messages=messages,
        temperature=temperature,
        max_tokens=max_tokens,
    )

    content = response.choices[0].message.content
    if not content:
        raise ValueError("Groq returned an empty response.")

    logger.debug("Groq response tokens: %s", response.usage)
    return content


@groq_retry
async def json_completion(
    messages:    list[Message],
    model:       str   = None,
    temperature: float = 0.3,
    max_tokens:  int   = 4096,
) -> dict[str, Any]:
    """
    JSON-mode chat completion.
    Forces Groq to return a valid JSON object.
    Falls back to regex extraction if JSON parsing fails.
    """
    client = get_client()
    chosen_model = model or settings.groq_model

    response = await client.chat.completions.create(
        model=chosen_model,
        messages=messages,
        temperature=temperature,
        max_tokens=max_tokens,
        response_format={"type": "json_object"},
    )

    raw = response.choices[0].message.content
    if not raw:
        raise ValueError("Groq returned an empty JSON response.")

    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        # Fallback: extract first JSON object from the string
        match = re.search(r"\{[\s\S]*\}", raw)
        if match:
            return json.loads(match.group())
        raise ValueError(f"Groq returned invalid JSON: {raw[:300]}")
