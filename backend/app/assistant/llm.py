"""Calls to OpenRouter's chat completions API (OpenAI-compatible format)."""

import httpx

from ..database import OPENROUTER_API_KEY, OPENROUTER_MODEL

URL = "https://openrouter.ai/api/v1/chat/completions"
TIMEOUT = httpx.Timeout(180.0, connect=15.0)


class LLMError(Exception):
    def __init__(self, message: str, status: int = 0, image_problem: bool = False, retryable: bool = False, wait: float = 0):
        super().__init__(message)
        self.status = status
        self.image_problem = image_problem
        self.retryable = retryable  # a passing problem (busy, rate limit, network): worth trying again
        self.wait = wait  # seconds the server asked us to wait, if it said


def configured() -> bool:
    return bool(OPENROUTER_API_KEY)


async def complete(messages: list[dict], tools: list[dict], tool_choice: str = "auto", model: str | None = None) -> dict:
    """One model turn. Returns the assistant message (content and/or tool_calls)."""
    if not OPENROUTER_API_KEY:
        raise LLMError("OPENROUTER_API_KEY is not set in .env (project folder).")
    body = {
        "model": model or OPENROUTER_MODEL,
        "messages": messages,
        "tools": tools,
        "tool_choice": tool_choice,
        "temperature": 0.2,
        "max_tokens": 4000,
    }
    headers = {
        "Authorization": f"Bearer {OPENROUTER_API_KEY}",
        "Content-Type": "application/json",
        "X-Title": "Portfolio site assistant",
    }
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.post(URL, json=body, headers=headers)
    except httpx.TimeoutException:
        raise LLMError("The model took too long to answer.", retryable=True)
    except httpx.HTTPError as err:
        raise LLMError(f"Could not reach OpenRouter: {err}", retryable=True)

    wait = 0.0
    try:
        wait = float(response.headers.get("retry-after", 0) or 0)
    except ValueError:
        pass
    try:
        data = response.json()
    except ValueError:
        raise LLMError(f"OpenRouter answered with status {response.status_code} and no JSON.", response.status_code, retryable=response.status_code != 401, wait=wait)

    error = data.get("error")
    if response.status_code >= 400 or error:
        message = (error or {}).get("message") if isinstance(error, dict) else str(error or "")
        message = message or f"status {response.status_code}"
        status = response.status_code if response.status_code >= 400 else int((error or {}).get("code") or 0) if isinstance(error, dict) and str((error or {}).get("code", "")).isdigit() else 0
        lowered = message.lower()
        image_problem = "image" in lowered and ("support" in lowered or "modalit" in lowered or "endpoint" in lowered)
        if status == 429 or "rate limit" in lowered:
            message = "The free model's rate limit was reached. Wait a minute and try again (free models also have a daily limit). " + f"Details: {message}"
        elif status in {401, 403}:
            message = f"OpenRouter refused the API key. Check OPENROUTER_API_KEY in .env (project folder). Details: {message}"
        retryable = not image_problem and (
            status in {0, 408, 409, 425, 429} or status >= 500 or "provider" in lowered or "overloaded" in lowered or "timeout" in lowered
        ) and status not in {400, 401, 402, 403, 404, 413}
        raise LLMError(message, status, image_problem, retryable=retryable, wait=wait)

    choices = data.get("choices") or []
    if not choices:
        raise LLMError("The model returned no answer.", retryable=True)
    message = choices[0].get("message") or {}
    return {
        "role": "assistant",
        "content": message.get("content") or "",
        "tool_calls": message.get("tool_calls") or [],
        "model": data.get("model", OPENROUTER_MODEL),
    }
