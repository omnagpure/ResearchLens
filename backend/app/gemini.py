"""Server-only Gemini REST adapter. No request bodies or secrets in errors."""

import math

import httpx
from fastapi import HTTPException

from .config import settings

EMBEDDING = "gemini-embedding-2"
DIMENSIONS = 768


async def call(client: httpx.AsyncClient, method: str, payload: dict):
    key = settings().gemini_api_key.get_secret_value()
    if not key:
        raise HTTPException(503, "Gemini is not configured. BM25 is available.")
    try:
        response = await client.post(
            "https://generativelanguage.googleapis.com/v1beta/models/" + method,
            headers={"x-goog-api-key": key},
            json=payload,
            timeout=45,
        )
        if response.status_code == 429:
            raise HTTPException(429, "Gemini quota reached. Try later or use BM25.")
        response.raise_for_status()
        return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(
            502, "Gemini unavailable. Check service settings or try later."
        ) from exc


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
