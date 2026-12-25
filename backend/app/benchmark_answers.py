"""Compare configured answer models on identical public passages, without model switching."""

import asyncio
import json
from statistics import median
from time import perf_counter

from fastapi import HTTPException

from . import answers, gemini
from .config import settings
from .evaluate import corpus
from .retrieval import bm25


async def benchmark():
    cfg = settings()
    primary = cfg.gemini_flash_model
    backup = next(gemini.fallback_methods(primary + ":generateContent")).split(":")[0]
    rows, names, questions = corpus()
    by_key = {row.key(): row for row in rows}
    results = {model: [] for model in (primary, backup)}
    cfg.gemini_fallback_models = ""
    for i, question in enumerate(questions[:5]):
        ranked = bm25(rows, question["question"])
        data = answers.AnswerRequest(
            question=question["question"],
            selected=list(names),
            passages=[by_key[key] for key, _ in ranked[:5]],
        )
        prompt, lookup, _ = answers.prepare(data)
        for model in (primary, backup) if i % 2 == 0 else (backup, primary):
            start = perf_counter()
            record = {"question": question["id"], "model": model, "labelledCitation": False}
            try:
                raw, _ = await answers.choose(prompt, model)
                claims, _, _ = answers.verify(raw, data, lookup)
                labels = {(e["doc"], e["page"]) for e in question["evidence"]}
                record["labelledCitation"] = any(
                    (names[p.documentId], p.page) in labels
                    for p in (data.passages[c["index"]] for c in claims)
                )
                record["verifiedCitation"] = bool(claims)
            except HTTPException as exc:
                record["error"] = exc.status_code
            except (ValueError, KeyError, TypeError, IndexError):
                record["error"] = "invalid response"
            record["seconds"] = round(perf_counter() - start, 2)
            results[model].append(record)
            print(json.dumps(record), flush=True)
    for model, records in results.items():
        times = [r["seconds"] for r in records if "error" not in r]
        print(
            json.dumps(
                {
                    "model": model,
                    "successful": len(times),
                    "requests": len(records),
                    "medianSeconds": median(times) if times else None,
                    "maxSeconds": max(times, default=None),
                    "withVerifiedCitation": sum(r.get("verifiedCitation", False) for r in records),
                    "withLabelledCitation": sum(r["labelledCitation"] for r in records),
                }
            )
        )


if __name__ == "__main__":
    asyncio.run(benchmark())
