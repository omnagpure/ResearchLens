"""Cache only public evaluation vectors under ignored tmp/. Requires explicit --live."""

import argparse
import asyncio
import hashlib
import json
from time import perf_counter

import httpx
from fastapi import HTTPException

from . import gemini
from .evaluate import ROOT, corpus

CACHE = ROOT / "tmp" / "phase7-vectors"


def path_for(text, query):
    tag = f"{gemini.EMBEDDING}:{gemini.DIMENSIONS}:{query}:{text}"
    return CACHE / (hashlib.sha256(tag.encode()).hexdigest() + ".json")


def vector(text, query=False):
    return json.loads(path_for(text, query).read_text())


async def cache(client, texts, query):
    missing = [s for s in dict.fromkeys(texts) if not path_for(s, query).exists()]
    size = min(64, gemini.settings().gemini_embedding_texts_per_minute)
    for i in range(0, len(missing), size):
        batch = missing[i : i + size]
        start = perf_counter()
        vectors = await gemini.embed(client, batch, query=query)
        for text, values in zip(batch, vectors, strict=True):
            path_for(text, query).write_text(json.dumps(values))
        print(
            "query" if query else "passage",
            len(batch),
            "texts in",
            round(perf_counter() - start, 2),
            "s",
            flush=True,
        )


async def run():
    CACHE.mkdir(parents=True, exist_ok=True)
    async with httpx.AsyncClient() as client:
        for strategy in ("sentence", "fixed", "paragraph"):
            rows, _, questions = corpus(strategy)
            print(strategy, len(rows), flush=True)
            await cache(client, [q["question"] for q in questions], True)
            await cache(client, [row.text for row in rows], False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", required=True)
    parser.parse_args()
    try:
        asyncio.run(run())
    except HTTPException as exc:
        raise SystemExit(f"{exc.status_code} {exc.detail}") from None
