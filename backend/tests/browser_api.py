"""Playwright server with a deterministic provider. Never loaded by the app."""

import json

from app import answers, gemini
from app.config import Settings
from app.main import app

__all__ = ["app"]


async def fixture_call(client, method, payload):
    assert method.endswith(":generateContent")
    question = json.loads(payload["contents"][0]["parts"][0]["text"])["question"]
    result = (
        {"claims": [], "missing": [question]}
        if "MMLU" in question
        else {"claims": ["S1.1"], "missing": []}
    )
    return {
        "candidates": [
            {"finishReason": "STOP", "content": {"parts": [{"text": json.dumps(result)}]}}
        ]
    }


answers.settings = lambda: Settings(gemini_api_key="dummy")
gemini.call = fixture_call
