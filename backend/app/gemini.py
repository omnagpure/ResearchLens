"""Server-only Gemini REST adapter. No request bodies or secrets in errors."""

import math
import re
from asyncio import sleep, timeout
from collections import deque
from email.utils import parsedate_to_datetime
from time import monotonic, time

import httpx
from fastapi import HTTPException

from .config import settings

EMBEDDING = "gemini-embedding-2"
DIMENSIONS = 768
ATTEMPT_TIMEOUT = 45
GENERATION_TIMEOUT = 105
MAX_ATTEMPTS = 3
WINDOW = 62  # One minute plus headroom for network timing.
TRANSIENT = {408, 429, 500, 502, 503, 504}
# Shared by answers and comparisons in this API process. Never applies to embeddings.
cooldowns: dict[str, float] = {}


def fallback_methods(primary: str):
    seen = {primary}
    for name in settings().gemini_fallback_models.split(","):
        name = name.strip()
        method = name + ":generateContent"
        if re.fullmatch(r"gemini-[a-zA-Z0-9._-]+", name) and method not in seen:
            seen.add(method)
            yield method


def quota_error():
    return HTTPException(429, "Gemini quota reached. Try later or use BM25.")


class EmbeddingBudget:
    """One rolling text budget across searches on this single-process API."""

    def __init__(self):
        self.sent = deque()

    async def reserve(self, count):
        limit = settings().gemini_embedding_texts_per_minute
        if not 1 <= count <= limit:
            raise ValueError("Embedding batch exceeds the configured budget.")
        while True:
            now = monotonic()
            while self.sent and self.sent[0] + WINDOW <= now:
                self.sent.popleft()
            overflow = len(self.sent) + count - limit
            if overflow <= 0:
                # No await between the capacity check and reservation. Include
                # retries because a timed-out request may have reached Gemini.
                self.sent.extend([now] * count)
                return
            await sleep(self.sent[overflow - 1] + WINDOW - now)


budget = EmbeddingBudget()


def retry_delay(response: httpx.Response) -> float | None:
    """Read the provider's wait instructions without exposing response content."""
    delays = []
    value = response.headers.get("Retry-After", "").strip()
    if value.isascii() and value.isdecimal():
        delays.append(float(value))
    elif value:
        try:
            delays.append(parsedate_to_datetime(value).timestamp() - time())
        except (ValueError, TypeError, OverflowError, OSError):
            pass
    try:
        details = response.json()["error"]["details"]
    except (KeyError, TypeError, ValueError):
        details = []
    if isinstance(details, list):
        for item in details:
            if not isinstance(item, dict):
                continue
            if match := re.fullmatch(r"(\d+(?:\.\d+)?)s", str(item.get("retryDelay", ""))):
                delays.append(float(match[1]))
            violations = item.get("violations")
            if isinstance(violations, list):
                for violation in violations:
                    if isinstance(violation, dict) and (
                        "perday" in str(violation.get("quotaId", "")).lower()
                        or str(violation.get("quotaValue")) == "0"
                    ):
                        return math.inf
    return max(delays, default=None)


async def call(client: httpx.AsyncClient, method: str, payload: dict):
    key = settings().gemini_api_key.get_secret_value()
    if not key:
        raise HTTPException(503, "Gemini is not configured. BM25 is available.")
    embedding = method.endswith(":batchEmbedContents")
    deadline = None if embedding else monotonic() + GENERATION_TIMEOUT
    backups = fallback_methods(method)
    active = method
    for attempt in range(MAX_ATTEMPTS):
        if embedding:
            await budget.reserve(len(payload["requests"]))
        else:
            now = monotonic()
            while cooldowns.get(active, 0) > now:
                active = next(backups, None)
                if active is None:
                    raise quota_error()
        remaining = (
            ATTEMPT_TIMEOUT if deadline is None else min(ATTEMPT_TIMEOUT, deadline - monotonic())
        )
        if remaining <= 0:
            raise HTTPException(502, "Gemini did not respond. Try later or use BM25.")
        last_attempt = attempt + 1 == MAX_ATTEMPTS
        delay = 2**attempt
        try:
            async with timeout(remaining):
                response = await client.post(
                    "https://generativelanguage.googleapis.com/v1beta/models/" + active,
                    headers={"x-goog-api-key": key},
                    json=payload,
                    timeout=remaining,
                )
            response.raise_for_status()
            result = response.json()
            if active != method and isinstance(result, dict):
                result["fallbackModel"] = active.removesuffix(":generateContent")
            return result
        except (TimeoutError, httpx.TimeoutException, httpx.NetworkError) as exc:
            if last_attempt:
                raise HTTPException(502, "Gemini did not respond. Try later or use BM25.") from exc
        except httpx.HTTPStatusError as exc:
            status = exc.response.status_code
            hint = retry_delay(exc.response)
            if status == 429 and hint is None:
                hint = WINDOW
            if status == 429 and not embedding:
                # Recheck daily/zero quota periodically rather than disabling a model forever.
                wait = 3600 if hint == math.inf else max(1, hint or WINDOW)
                now = monotonic()
                cooldowns[active] = max(cooldowns.get(active, 0), now + wait)
                if last_attempt:
                    raise quota_error() from exc
                continue
            delay = max(delay, hint or 0)
            if status not in TRANSIENT or last_attempt or delay > (90 if embedding else 15):
                if status == 429:
                    raise quota_error() from exc
                raise HTTPException(
                    502, "Gemini unavailable. Check service settings or try later."
                ) from exc
        except (httpx.HTTPError, ValueError) as exc:
            raise HTTPException(502, "Invalid response from Gemini. Try again later.") from exc
        if deadline is not None and monotonic() + delay >= deadline:
            raise HTTPException(502, "Gemini did not respond. Try later or use BM25.")
        await sleep(delay)


async def embed(client: httpx.AsyncClient, texts: list[str], query: bool = False):
    prefix = "task: search result | query: " if query else "title: none | text: "
    requests = [
        {
            "model": f"models/{EMBEDDING}",
            "content": {"parts": [{"text": prefix + text}]},
            "outputDimensionality": DIMENSIONS,
        }
        for text in texts
    ]
    raw = await call(client, f"{EMBEDDING}:batchEmbedContents", {"requests": requests})
    try:
        vectors = [entry["values"] for entry in raw["embeddings"]]
        if len(vectors) != len(texts) or any(
            len(v) != DIMENSIONS or not all(map(math.isfinite, v)) or not any(v) for v in vectors
        ):
            raise ValueError
        return vectors
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(502, "Invalid embedding response.") from exc
