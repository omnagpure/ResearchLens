"""Phase 7. No network. Use --vectors only after populating the public vector cache."""

import argparse
import asyncio
import json
import math
import platform
import statistics
import sys
from time import perf_counter

from qdrant_client import AsyncQdrantClient, models

from . import gemini, retrieval
from .benchmark_vectors import vector
from .comparison import CompareSearch, gather
from .evaluate import ROOT, corpus


def summary(samples):
    ordered = sorted(samples)
    if not ordered:
        return {"n": 0}
    return {
        "n": len(samples),
        "medianMs": round(statistics.median(ordered), 2),
        "p95Ms": round(ordered[math.ceil(0.95 * len(ordered)) - 1], 2),
    }


def peak_mib():
    if sys.platform == "win32":
        import ctypes as c

        class Counters(c.Structure):
            _fields_ = [
                ("size", c.c_uint32),
                ("faults", c.c_uint32),
                ("peak", c.c_size_t),
                ("other", c.c_size_t * 7),
            ]

        info = Counters()
        info.size = c.sizeof(info)
        if not c.windll.psapi.GetProcessMemoryInfo(c.c_void_p(-1), c.byref(info), info.size):
            raise c.WinError()
        return round(info.peak / 2**20, 1)
    import resource

    return round(
        resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        / (2**20 if sys.platform == "darwin" else 1024),
        1,
    )


def metrics(questions, hits):
    found = total = covered = required = 0
    misses = {}
    for q in questions:
        labels = {(e["doc"], e["page"]) for e in q["evidence"]}
        pages = {(item[0], int(item[1:])) for item in hits[q["id"]][:5]}
        found += len(labels & pages)
        total += len(labels)
        if labels - pages:
            misses[q["id"]] = sorted(d + str(p) for d, p in labels - pages)
        docs = {d for d, _ in labels}
        if len(docs) > 1:
            required += len(docs)
            covered += len({d for d, _ in labels & pages})
    return {"pages": [found, total], "multiDocs": [covered, required], "misses": misses}


async def index_vectors(db, keys, rows):
    values = [vector(p.text) for p in rows]
    start = perf_counter()
    await db.create_collection(
        retrieval.COLLECTION,
        vectors_config=models.VectorParams(size=gemini.DIMENSIONS, distance=models.Distance.COSINE),
    )
    await db.upsert(
        retrieval.COLLECTION,
        points=[models.PointStruct(id=k, vector=v) for k, v in zip(keys, values, strict=True)],
        wait=True,
    )
    return (perf_counter() - start) * 1000


async def benchmark(strategy, split, vectors):
    spec = json.loads((ROOT / "evaluation/questions.json").read_text(encoding="utf8"))
    questions = [
        q for q in spec["questions"] if (q["id"] in spec["heldOut"]) == (split == "heldout")
    ]
    extraction = []
    for _ in range(5):
        start = perf_counter()
        rows, names, _ = corpus(strategy)
        extraction.append((perf_counter() - start) * 1000)
    keys = [r.key() for r in rows]
    pages = {r.key(): names[r.documentId] + str(r.page) for r in rows}
    result = {
        "strategy": strategy,
        "split": split,
        "python": platform.python_version(),
        "passages": len(rows),
        "extraction": summary(extraction),
    }
    hits = {"bm25": {}, "balanced": {}}
    if vectors:
        hits.update(semantic={}, hybrid={})
    timings = {method: [] for method in hits}
    db = AsyncQdrantClient(":memory:") if vectors else None
    try:
        if vectors:
            index_times = []
            for i in range(5):
                if i:
                    await db.delete_collection(retrieval.COLLECTION)
                index_times.append(await index_vectors(db, keys, rows))
            result["index"] = summary(index_times)
        for q in questions:
            code, text = q["id"], q["question"]
            start = perf_counter()
            lexical = retrieval.bm25(rows, text)
            bm = (perf_counter() - start) * 1000
            timings["bm25"].append(bm)
            hits["bm25"][code] = [pages[k] for k, _ in lexical[:5]]
            if vectors:
                query = vector(text, True)
                start = perf_counter()
                dense = await retrieval.nearest(db, query, keys)
                timings["semantic"].append((perf_counter() - start) * 1000)
                fused = retrieval.fuse(lexical[:50], dense)
                timings["hybrid"].append(bm + (perf_counter() - start) * 1000)
                for name, ranks in (("semantic", dense), ("hybrid", fused)):
                    hits[name][code] = [pages[k] for k, _ in ranks[:5]]
            selected = CompareSearch(
                question=text, mode="keyword", selected=list(names), passages=rows
            )
            start = perf_counter()
            balanced = await gather(selected, "")
            timings["balanced"].append((perf_counter() - start) * 1000)
            hits["balanced"][code] = [pages[r.key()] for r in balanced]
    finally:
        if db is not None:
            await db.close()
    result["peakMiB"] = peak_mib()
    result["methods"] = {
        m: {**metrics(questions, ranks), "ranking": summary(timings[m])}
        for m, ranks in hits.items()
    }
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("strategy", choices=("fixed", "sentence", "paragraph"))
    parser.add_argument("--split", choices=("dev", "heldout"), default="dev")
    parser.add_argument("--vectors", action="store_true")
    args = parser.parse_args()
    report = asyncio.run(benchmark(args.strategy, args.split, args.vectors))
    print(json.dumps(report))
