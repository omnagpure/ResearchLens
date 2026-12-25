import asyncio
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from qdrant_client import AsyncQdrantClient, models

from app import gemini, retrieval
from app.config import Settings
from app.main import app
from app.retrieval import COLLECTION, Passage, bm25, fuse, semantic

a, b = uuid4(), uuid4()


def row(doc, text, page=1):
    return Passage(documentId=doc, page=page, text=text, startOffset=0)


def test_rankings():
    rows = [row(a, "training training sample"), row(b, "training data")]
    assert bm25(rows, "training")[0][0] == rows[0].key()
    assert bm25(rows, "missing") == []
    assert fuse([("a", 100), ("b", 1)], [("b", 0.9)])[0][0] == "b"


def test_api_filters_selection_before_ranking():
    client = TestClient(app)
    body = {
        "question": "training",
        "selected": [str(a)],
        "mode": "keyword",
        "passages": [row(doc, "training data").model_dump(mode="json") for doc in [a, b]],
    }
    hits = client.post("/api/search", json=body).json()
    assert len(hits) == 1 and hits[0]["documentId"] == str(a) and "text" not in hits[0]
    body["mode"] = "hybrid"
    assert client.post("/api/search", json=body).status_code == 403
    body["selected"] = []
    assert client.post("/api/search", json=body).status_code == 422


def test_qdrant_selection_reuse_and_deletion(monkeypatch):
    async def run():
        db = AsyncQdrantClient(":memory:")
        calls = []

        async def fake(client, texts, query=False):
            calls.append((query, texts))
            return [[1.0, 0.0] if text == "cat" or query else [0.0, 1.0] for text in texts]

        monkeypatch.setattr(gemini, "embed", fake)
        monkeypatch.setattr(gemini, "DIMENSIONS", 2)
        first, second = row(a, "cat"), row(b, "dog")
        await db.create_collection(
            COLLECTION, vectors_config=models.VectorParams(size=2, distance=models.Distance.COSINE)
        )
        wide = await semantic(db, None, [first, second], "kitten")
        assert wide[0][0] == first.key()
        narrow = await semantic(db, None, [second], "kitten")
        assert [key for key, _ in narrow] == [second.key()]
        assert [texts for q, texts in calls if not q] == [["cat", "dog"]]
        points, _ = await db.scroll(COLLECTION)
        assert all(set(p.payload) == {"document"} for p in points)
        monkeypatch.setattr(retrieval, "cloud", lambda: db)

        async def keep_open():
            pass

        close = db.close
        monkeypatch.setattr(db, "close", keep_open)
        await retrieval.forget(retrieval.Removal(documents=[a]))
        assert (await db.count(COLLECTION)).count == 1
        await close()

    asyncio.run(run())


def test_embedding_payload_and_quota(monkeypatch):
    monkeypatch.setattr(gemini, "settings", lambda: Settings(gemini_api_key="test"))

    def handle(request):
        assert request.url.path.endswith(":batchEmbedContents")
        assert request.headers["x-goog-api-key"] == "test"
        if b"task: search result" in request.content:
            return httpx.Response(429, headers={"Retry-After": "3600"})
        assert b"title: none | text: example" in request.content
        return httpx.Response(200, json={"embeddings": [{"values": [1.0] * gemini.DIMENSIONS}]})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
            assert len((await gemini.embed(client, ["example"]))[0]) == gemini.DIMENSIONS
            with pytest.raises(gemini.HTTPException) as exc:
                await gemini.embed(client, ["example"], query=True)
            assert exc.value.status_code == 429

    asyncio.run(run())


@pytest.mark.parametrize("mode", ["semantic", "hybrid"])
def test_cloud_search_route_filters_before_embedding(monkeypatch, mode):
    calls = []

    async def fake(client, texts, query=False):
        calls.append(texts)
        return [[1.0] * gemini.DIMENSIONS for _ in texts]

    monkeypatch.setattr(gemini, "embed", fake)
    monkeypatch.setattr(retrieval, "cloud", lambda: AsyncQdrantClient(":memory:"))
    monkeypatch.setattr(retrieval, "settings", lambda: Settings(gemini_api_key="dummy"))
    body = {
        "mode": mode,
        "question": "training",
        "selected": [str(b)],
        "passages": [
            row(a, "private").model_dump(mode="json"),
            row(b, "training paper").model_dump(mode="json"),
        ],
    }
    response = TestClient(app).post(
        "/api/search", json=body, headers={"X-ResearchLens-Consent": "embed"}
    )
    assert response.status_code == 200
    assert calls == [["training paper"], ["training"]]
    assert [item["documentId"] for item in response.json()] == [str(b)]


def test_prepare_only_indexes_selected_passages_once(monkeypatch):
    db = AsyncQdrantClient(":memory:")
    calls = []

    async def embed(client, texts, query=False):
        calls.append((query, texts))
        return [[1.0, 0.0] for _ in texts]

    async def keep_open():
        pass

    monkeypatch.setattr(db, "close", keep_open)
    monkeypatch.setattr(retrieval, "cloud", lambda: db)
    monkeypatch.setattr(retrieval, "settings", lambda: Settings(gemini_api_key="test"))
    monkeypatch.setattr(gemini, "embed", embed)
    monkeypatch.setattr(gemini, "DIMENSIONS", 2)
    body = {
        "selected": [str(a)],
        "passages": [
            row(a, "selected").model_dump(mode="json"),
            row(b, "excluded").model_dump(mode="json"),
        ],
    }
    consent = {"X-ResearchLens-Consent": "embed"}
    with TestClient(app) as client:
        assert client.post("/api/index", json=body).status_code == 403
        for _ in range(2):
            assert client.post("/api/index", json=body, headers=consent).json() == {"ready": True}
        response = client.post(
            "/api/search", json={**body, "mode": "hybrid", "question": "what"}, headers=consent
        )
        assert response.status_code == 200
        assert "query_embedding;dur=" in response.headers["server-timing"]
        assert "passage_embeddings" not in response.headers["server-timing"]
    assert calls == [(False, ["selected"]), (True, ["what"])]


def test_document_locks_allow_disjoint_work_and_order_conflicting_work():
    async def run():
        async def take(documents):
            async with retrieval.lock_documents(documents):
                return True

        async with retrieval.lock_documents([a]):
            waiting = asyncio.create_task(take([a, b]))
            # Use a third ID since the waiter may already hold b in sorted order.
            assert await asyncio.wait_for(take([uuid4()]), 1)
            assert not waiting.done()
        assert await asyncio.wait_for(waiting, 1)

    asyncio.run(run())
