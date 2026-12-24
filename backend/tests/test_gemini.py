"""Exercise provider retries and indexing with a fake clock and no network."""

import asyncio
import json
from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException, Request
from qdrant_client import AsyncQdrantClient

from app import comparison, gemini, retrieval
from app.config import Settings


@pytest.fixture
def clock(monkeypatch):
    waits = []

    async def advance(seconds):
        assert seconds > 0
        waits.append(seconds)

    cfg = Settings(gemini_api_key="test", gemini_embedding_texts_per_minute=80)
    monkeypatch.setattr(gemini, "settings", lambda: cfg)
    monkeypatch.setattr(retrieval, "settings", lambda: cfg)
    monkeypatch.setattr(gemini, "budget", gemini.EmbeddingBudget())
    monkeypatch.setattr(gemini, "cooldowns", {})
    monkeypatch.setattr(gemini, "monotonic", lambda: sum(waits))
    monkeypatch.setattr(gemini, "sleep", advance)
    monkeypatch.setattr(gemini, "DIMENSIONS", 2)
    return waits


def test_quota_fallback_skips_cooling_models_then_restores_primary(clock):
    calls = []
    primary = "gemini-3.8-flash"
    lite = "gemini-3.5-flash-lite"
    backup = "gemini-3.6-flash"
    gemini.settings().gemini_fallback_models = f"{primary}, {lite}, {lite}, {backup}"

    def handle(request):
        calls.append(request.url.path.split("/")[-1].removesuffix(":generateContent"))
        assert json.loads(request.content) == {"contents": []}
        if len(calls) == 1:
            return httpx.Response(429, headers={"Retry-After": "30"})
        if len(calls) == 2:
            details = [{"violations": [{"quotaId": "RequestsPerDayPerModel"}]}]
            return httpx.Response(429, json={"error": {"details": details}})
        return httpx.Response(200, json={"ok": True})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
            method = primary + ":generateContent"
            for _ in range(2):
                result = await gemini.call(client, method, {"contents": []})
                assert result["fallbackModel"] == backup
            assert clock == []
            clock.append(30)
            assert await gemini.call(client, method, {"contents": []}) == {"ok": True}
        assert calls == [primary, lite, backup, backup, primary]

    asyncio.run(run())


@pytest.mark.parametrize("backups,expected", [("", 1), ("gemini-a,gemini-b", 3)])
def test_quota_exhaustion_does_not_resend_while_cooling(clock, backups, expected):
    calls = []
    gemini.settings().gemini_fallback_models = backups

    def handle(request):
        calls.append(request.url.path)
        return httpx.Response(429, text="private")

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
            for _ in range(2):
                with pytest.raises(HTTPException) as caught:
                    await gemini.call(client, "gemini-primary:generateContent", {})
                assert caught.value.status_code == 429
                assert "private" not in caught.value.detail
        assert len(calls) == expected and clock == []

    asyncio.run(run())


def test_timeout_then_success_emits_one_comparison(monkeypatch, clock):
    requests = []

    async def post(self, url, **kwargs):
        requests.append(kwargs["json"])
        if len(requests) == 1:
            raise httpx.ReadTimeout("slow")
        part = {"text": '{"cells":[]}'}
        candidate = {"finishReason": "STOP", "content": {"parts": [part]}}
        return httpx.Response(
            200, json={"candidates": [candidate]}, request=httpx.Request("POST", url)
        )

    async def run():
        a, b = uuid4(), uuid4()
        data = comparison.Compare(
            selected=[a, b],
            question="Compare Atlas test F1",
            passages=[
                {
                    "documentId": a,
                    "page": 1,
                    "startOffset": 0,
                    "text": "Alpha achieved 80 F1 on the Atlas test split.",
                }
            ],
        )
        prompt, allowed = comparison.make_prompt(data)
        events = [event async for event in comparison.compare_stream(data, prompt, allowed)]
        assert (
            len(events) == 2
            and events[0].startswith("event: start")
            and events[1].startswith("event: done")
        )
        assert '"score":{"index":0,"quote":"80"}' in events[1]
        assert requests == [prompt, prompt] and clock == [1]

    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    asyncio.run(run())


@pytest.mark.parametrize(
    "status,expected", [(400, 1), (401, 1), (403, 1), (503, 3), (504, 3), (None, 3)]
)
def test_generation_retry_bounds_and_safe_errors(clock, status, expected):
    calls = []

    def handle(request):
        calls.append(request)
        if status is None:
            raise httpx.ReadTimeout("private")
        return httpx.Response(status, text="private")

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
            with pytest.raises(HTTPException) as caught:
                await gemini.call(client, "model:generateContent", {})
        assert caught.value.status_code == 502 and "private" not in caught.value.detail
        assert len(calls) == expected and clock == [1, 2][: expected - 1]

    asyncio.run(run())


def test_timeout_then_unavailable_recovers_within_generation_deadline(clock):
    timeouts = []

    def handle(request):
        timeouts.append(request.extensions["timeout"]["read"])
        if len(timeouts) == 1:
            clock.append(45)
            raise httpx.ReadTimeout("slow")
        if len(timeouts) == 2:
            clock.append(10)
            return httpx.Response(503, headers={"Retry-After": "7"})
        return httpx.Response(200, json={"ok": True})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
            assert await gemini.call(client, "model:generateContent", {}) == {"ok": True}
        assert clock == [45, 1, 10, 7]
        assert timeouts == [45, 45, 42]

    asyncio.run(run())


def vectors(n):
    return httpx.Response(200, json={"embeddings": [{"values": [1.0, 0.0]}] * n})


def test_embedding_respects_retry_hints_and_counts_attempts(clock):
    attempts = []

    def handle(request):
        attempts.append(sum(clock))
        if len(attempts) == 1:
            return httpx.Response(
                429,
                headers={"Retry-After": "3"},
                json={"error": {"details": [{"retryDelay": "4.5s"}]}},
            )
        if len(attempts) == 2:
            raise httpx.ReadTimeout("slow")
        return vectors(32)

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
            assert len(await gemini.embed(client, ["example"] * 32)) == 32
        # Two batches fit. The third must wait until the first expires.
        assert attempts == [0, 4.5, gemini.WINDOW]

    asyncio.run(run())


@pytest.mark.parametrize("daily", [True, False])
def test_daily_limit_stops_and_unknown_quota_is_bounded(clock, daily):
    calls = []

    def handle(request):
        calls.append(request)
        details = [{"violations": [{"quotaId": "EmbeddingsPerDayPerProject"}]}] if daily else []
        return httpx.Response(429, json={"error": {"details": details}})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
            with pytest.raises(HTTPException) as caught:
                await gemini.embed(client, ["example"])
        assert caught.value.status_code == 429
        assert len(calls) == (1 if daily else 3)
        assert clock == ([] if daily else [gemini.WINDOW] * 2)

    asyncio.run(run())


def test_200_passages_are_paced_and_questions_share_the_budget(clock):
    sent = []

    def handle(request):
        n = len(json.loads(request.content)["requests"])
        sent.append((sum(clock), n))
        return vectors(n)

    async def run():
        doc = uuid4()
        rows = [
            retrieval.Passage(documentId=doc, page=1, startOffset=i, text="sample")
            for i in range(200)
        ]
        db = AsyncQdrantClient(":memory:")
        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
            await retrieval.semantic(db, client, rows, "first")
            await retrieval.semantic(db, client, rows, "second")
        await db.close()
        assert sent == [(0, 64), (62, 64), (124, 64), (124, 8), (124, 1), (124, 1)]

    asyncio.run(run())


def test_cancel_during_pacing_then_resume_only_missing_vectors(clock, monkeypatch):
    gemini.settings().gemini_embedding_texts_per_minute = 2
    sent = []

    def handle(request):
        items = json.loads(request.content)["requests"]
        sent.append([item["content"]["parts"][0]["text"] for item in items])
        return vectors(len(items))

    async def run():
        waiting = asyncio.Event()

        async def block(seconds):
            waiting.set()
            await asyncio.Future()

        async def receive():
            await waiting.wait()
            return {"type": "http.disconnect"}

        doc = uuid4()
        rows = [
            retrieval.Passage(documentId=doc, page=i, startOffset=0, text=str(i))
            for i in range(1, 4)
        ]
        db = AsyncQdrantClient(":memory:")
        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
            request = Request({"type": "http"}, receive)
            with monkeypatch.context() as patch:
                patch.setattr(gemini, "sleep", block)
                with pytest.raises(HTTPException) as caught:
                    async with asyncio.timeout(5):
                        await retrieval.while_connected(
                            request, retrieval.semantic(db, client, rows, "query")
                        )
                assert caught.value.status_code == 499 and len(sent) == 1
            assert (await db.count(retrieval.COLLECTION)).count == 2
            await retrieval.semantic(db, client, rows, "query")
            assert (await db.count(retrieval.COLLECTION)).count == 3
        await db.close()
        assert [len(batch) for batch in sent] == [2, 1, 1]
        assert sent[1][0].endswith("text: 3") and clock == [gemini.WINDOW]

    asyncio.run(run())
