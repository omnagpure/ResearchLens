import asyncio
import json
from unittest.mock import AsyncMock

import pymupdf as pdf
import pytest
from fastapi.testclient import TestClient

from app import ingestion
from app.main import app
from tests.scan_fixture import scanned_pdf

client = TestClient(app)
headers = {"Content-Type": "application/pdf", "Accept": ingestion.STREAM_TYPE}


@pytest.mark.parametrize("rotation", [0, 90, 180, 270])
def test_actual_scan_text_and_highlights(rotation):
    data = scanned_pdf(rotation=rotation)
    with pdf.open(stream=data, filetype="pdf") as doc:
        assert not doc[0].get_text()
    (page,) = ingestion.extract(data)["readable"]
    assert page["ocr"] and "240 volunteers" in page["text"] and "75 samples" in page["text"]
    (passage,) = page["passages"]
    assert page["text"][passage["startOffset"] : passage["endOffset"]] == passage["text"]
    first = passage["regions"][0]
    assert first["x"] == pytest.approx(32 / 420, abs=0.01)
    assert first["y"] == pytest.approx(48 / 280, abs=0.015)
    assert first["width"] > 0.6


def test_sparse_native_footer_is_preserved_once():
    (page,) = ingestion.extract(scanned_pdf(footer=True))["readable"]
    assert page["ocr"]
    assert page["text"].count("Native footer") == 1
    assert page["text"].count("240 volunteers") == 1


def test_only_scanned_pages_in_a_mixed_file_use_ocr():
    response = client.post("/api/extract", content=scanned_pdf(mixed=True), headers=headers)
    assert response.status_code == 200
    native, scan, done = map(json.loads, response.text.splitlines())
    assert native == {"page": 1, "pages": 2, "ocr": False}
    assert scan == {"page": 2, "pages": 2, "ocr": True}
    first, second = done["result"]["readable"]
    assert not first.get("ocr") and first["text"] == "Introduction to the study."
    assert second["page"] == 2 and second["ocr"] and "240 volunteers" in second["text"]


def test_cancel_before_next_scan_stops_work(monkeypatch):
    called = []

    def fake(page, words):
        called.append(page.number)
        return []

    monkeypatch.setattr(ingestion, "recognize", fake)

    async def run():
        request = AsyncMock()
        request.is_disconnected.side_effect = [False, False, True]
        stream = ingestion.stream_extraction(scanned_pdf(copies=3), request)
        return [json.loads(event)["page"] async for event in stream]

    assert asyncio.run(run()) == [1, 2]
    assert called == [0]


def test_ocr_failure_keeps_other_pages_and_reports_unreadable_upload(monkeypatch):
    def failed(page, words):
        raise RuntimeError("OCR unavailable")

    monkeypatch.setattr(ingestion, "recognize", failed)
    result = ingestion.extract(scanned_pdf(mixed=True))
    assert len(result["readable"]) == 1
    assert "Page 2" in result["warnings"][0]
    response = client.post("/api/extract", content=scanned_pdf(), headers=headers)
    assert "OCR" in json.loads(response.text.splitlines()[-1])["error"]
