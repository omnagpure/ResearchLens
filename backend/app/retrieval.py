"""Python retrieval pipeline. Only selected passages enter either ranking."""

import asyncio
import math
import re
import unicodedata
from collections import Counter
from contextlib import AsyncExitStack, asynccontextmanager
from typing import Literal
from uuid import UUID, uuid5
from weakref import WeakValueDictionary

import httpx
from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator
from qdrant_client import AsyncQdrantClient, models

from . import gemini
from .config import settings
from .timing import stage

router = APIRouter()
# A deletion must finish after any in-flight indexing on this single-process API.
collection_lock = asyncio.Lock()
document_locks = WeakValueDictionary()


@asynccontextmanager
async def lock_documents(documents):
    async with AsyncExitStack() as stack:
        with stage("queue"):
            for doc in sorted(set(documents)):
                lock = document_locks.setdefault(doc, asyncio.Lock())
                await stack.enter_async_context(lock)
        yield


COLLECTION = "researchlens_gemini2_768_v1"
STOP = {
    "a",
    "an",
    "and",
    "are",
    "as",
    "at",
    "be",
    "by",
    "did",
    "do",
    "does",
    "for",
    "from",
    "how",
    "in",
    "is",
    "it",
    "of",
    "on",
    "or",
    "that",
    "the",
    "to",
    "was",
    "were",
    "what",
    "which",
    "with",
}


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Question(Model):
    question: str = Field(min_length=1, max_length=1024)

    @field_validator("question")
    @classmethod
    def validate_query(cls, value):
        if not value.strip() or len(value.encode()) > 1024:
            raise ValueError("Invalid question size")
        return value.strip()


class Passage(Model):
    documentId: UUID
    page: int = Field(ge=1, le=100)
    startOffset: int = Field(ge=0, le=1_000_000)
    text: str = Field(min_length=1, max_length=900)

    def key(self):
        return str(uuid5(self.documentId, f"{self.page}/{self.startOffset}/{self.text}"))


class Selection(Model):
    selected: list[UUID] = Field(min_length=1, max_length=5)
    passages: list[Passage] = Field(min_length=1, max_length=2500)

    def eligible(self):
        rows = [p for p in self.passages if p.documentId in self.selected]
        if not rows or sum(len(p.text) for p in rows) > 1_000_000:
            raise HTTPException(422, "Invalid selection or library size.")
        return rows


class Search(Question, Selection):
    mode: Literal["keyword", "semantic", "hybrid"]


def terms(text):
    normalized = unicodedata.normalize("NFKC", text).casefold()
    normalized = re.sub(r"(?<=\w)-\s+(?=\w)", "", normalized)
    return [t for t in re.findall(r"[^\W_]+(?:\.\d+)?", normalized) if t not in STOP]


def bm25(rows: list[Passage], question: str):
    counts = [Counter(terms(p.text)) for p in rows]
    average = sum(c.total() for c in counts) / len(rows) or 1
    weights = {}
    for term in dict.fromkeys(terms(question)):
        frequency = sum(term in c for c in counts)
        weights[term] = math.log1p((len(rows) - frequency + 0.5) / (frequency + 0.5))
    hits = []
    for row, c in zip(rows, counts):
        norm = 1.2 * (0.25 + 0.75 * c.total() / average)
        score = sum(weight * c[t] * 2.2 / (c[t] + norm) for t, weight in weights.items() if c[t])
        if score:
            hits.append((row.key(), score))
    return sorted(hits, key=lambda hit: -hit[1])


def fuse(*rankings):
    scores = Counter()
    for ranking in rankings:
        for position, (key, _) in enumerate(ranking, 1):
            scores[key] += 1 / (60 + position)
    return scores.most_common()


def cloud():
    cfg = settings()
    if not cfg.qdrant_url.startswith("https://") or not cfg.qdrant_api_key:
        raise HTTPException(503, "Qdrant Cloud is not configured. Use BM25.")
    return AsyncQdrantClient(
        url=cfg.qdrant_url,
        api_key=cfg.qdrant_api_key.get_secret_value(),
        check_compatibility=False,
        timeout=20,
    )


async def semantic(db, client, rows, question, *, per_document=False):
    by_key = {row.key(): row for row in rows}
    keys = list(by_key)
    async with lock_documents(row.documentId for row in rows):
        await ensure_indexed(db, client, by_key, keys)
    if question is None:
        return
    with stage("query_embedding"):
        (vector,) = await gemini.embed(client, [question], query=True)
    if per_document:
        # A global top-k can leave a paper with no candidates even if it
        # contains a relevant result. Reuse one query vector across filters.
        groups = {}
        for key, row in by_key.items():
            groups.setdefault(row.documentId, []).append(key)
        return {doc: await nearest(db, vector, ids) for doc, ids in groups.items()}
    return await nearest(db, vector, keys)


async def ensure_collection(db):
    if not await db.collection_exists(COLLECTION):
        await db.create_collection(
            COLLECTION,
            vectors_config=models.VectorParams(
                size=gemini.DIMENSIONS, distance=models.Distance.COSINE
            ),
        )
        await db.create_payload_index(COLLECTION, "document", models.PayloadSchemaType.KEYWORD)


async def ensure_indexed(db, client, by_key, keys):
    async with collection_lock:
        with stage("vector_store"):
            await ensure_collection(db)
    # ID-only lookups are much smaller than embedding requests or vector writes.
    missing = []
    for i in range(0, len(keys), 512):
        chunk = keys[i : i + 512]
        with stage("vector_store"):
            existing = await db.retrieve(
                COLLECTION, ids=chunk, with_payload=False, with_vectors=False
            )
        known = {str(point.id) for point in existing}
        missing.extend(key for key in chunk if key not in known)

    async def save_batch(batch):
        with stage("passage_embeddings"):
            vectors = await gemini.embed(client, [by_key[key].text for key in batch])
        points = [
            models.PointStruct(
                id=key, vector=vector, payload={"document": str(by_key[key].documentId)}
            )
            for key, vector in zip(batch, vectors, strict=True)
        ]
        with stage("vector_store"):
            await db.upsert(COLLECTION, points=points, wait=True)

    size = gemini.EMBEDDING_BATCH_SIZE
    for i in range(0, len(missing), 2 * size):
        tasks = [
            asyncio.create_task(save_batch(missing[j : j + size]))
            for j in range(i, min(i + 2 * size, len(missing)), size)
        ]
        try:
            await asyncio.gather(*tasks)
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)


async def nearest(db, vector, keys):
    with stage("vector_query"):
        matches = await db.query_points(
            COLLECTION,
            query=vector,
            query_filter=models.Filter(must=[models.HasIdCondition(has_id=keys)]),
            limit=min(50, len(keys)),
            with_payload=False,
            with_vectors=False,
        )
    allowed = set(keys)
    return [(str(p.id), p.score) for p in matches.points if str(p.id) in allowed]


async def while_connected(request: Request, operation):
    # FastAPI has already read the JSON body. Stop queued or sleeping work
    # when the browser cancels instead of sending more batches in the background.
    work = asyncio.create_task(operation)
    disconnect = asyncio.create_task(request.receive())
    try:
        await asyncio.wait((work, disconnect), return_when=asyncio.FIRST_COMPLETED)
        if not work.done() and disconnect.result()["type"] == "http.disconnect":
            raise HTTPException(499, "Search cancelled.")
        return await work
    finally:
        for task in (work, disconnect):
            task.cancel()
        await asyncio.gather(work, disconnect, return_exceptions=True)


async def vector_ranks(data, rows, consent, *, per_document=False, request=None):
    if consent != "embed":
        raise HTTPException(403, "Embedding consent required.")
    if not settings().gemini_api_key:
        raise HTTPException(503, "Gemini is not configured. Use BM25.")

    async def rank():
        async with httpx.AsyncClient() as client:
            db = cloud()
            try:
                question = data.question if isinstance(data, Question) else None
                return await semantic(db, client, rows, question, per_document=per_document)
            finally:
                await db.close()

    try:
        return await while_connected(request, rank()) if request is not None else await rank()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(502, "Cloud search unavailable. Use BM25.") from exc


@router.post("/api/index")
async def prepare_index(
    request: Request, data: Selection, x_researchlens_consent: str = Header("")
):
    rows = data.eligible()
    await vector_ranks(data, rows, x_researchlens_consent, request=request)
    return {"ready": True}


@router.post("/api/search")
async def search(request: Request, data: Search, x_researchlens_consent: str = Header("")):
    rows = data.eligible()
    if data.mode == "keyword":
        ranks = bm25(rows, data.question)
    else:
        semantic_ranks = await vector_ranks(data, rows, x_researchlens_consent, request=request)
        ranks = (
            semantic_ranks
            if data.mode == "semantic"
            else fuse(bm25(rows, data.question)[:50], semantic_ranks)
        )
    by_key = {p.key(): p for p in rows}
    return [
        {"score": score, **by_key[key].model_dump(exclude={"text"})} for key, score in ranks[:5]
    ]


class Removal(Model):
    documents: list[UUID] = Field(min_length=1, max_length=5)


@router.post("/api/forget")
async def forget(data: Removal):
    db = cloud()
    try:
        async with lock_documents(data.documents):
            await delete_vectors(db, data)
        return {"removed": True}
    except Exception as exc:
        raise HTTPException(502, "Could not remove cloud vectors.") from exc
    finally:
        await db.close()


async def delete_vectors(db, data):
    if await db.collection_exists(COLLECTION):
        selection = models.Filter(
            must=[
                models.FieldCondition(
                    key="document", match=models.MatchAny(any=[str(d) for d in data.documents])
                )
            ]
        )
        await db.delete(COLLECTION, points_selector=selection, wait=True)
