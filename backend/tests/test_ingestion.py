import pymupdf as pdf
import pytest
from fastapi.testclient import TestClient

from app.ingestion import MAX_BYTES, WINDOW
from app.main import app

client = TestClient(app)


def upload(data):
    return client.post("/api/extract", content=data, headers={"Content-Type": "application/pdf"})


def fixture(rotation=0, locked=False):
    with pdf.open() as doc:
        doc.new_page()
        page = doc.new_page()
        page.insert_textbox((10, 10, 500, 800), "Public research paper. " * 100, fontsize=10)
        page.set_rotation(rotation)
        if locked:
            return doc.tobytes(encryption=pdf.PDF_ENCRYPT_AES_256, owner_pw="owner", user_pw="read")
        return doc.tobytes()


@pytest.mark.parametrize("rotation", [0, 90, 180, 270])
def test_page_coordinates_and_offsets(rotation):
    response = upload(fixture(rotation))
    assert response.status_code == 200
    data = response.json()
    assert len(data["warnings"]) == 1 and data["pages"] == 2
    (page,) = data["readable"]
    assert page["page"] == 2 and len(page["passages"]) > 1
    for item in page["passages"]:
        assert item["text"] == page["text"][item["startOffset"] : item["endOffset"]]
        assert 0 < len(item["text"]) <= WINDOW and item["regions"]
        for r in item["regions"]:
            assert 0 <= r["x"] < r["x"] + r["width"] <= 1.000001
            assert 0 <= r["y"] < r["y"] + r["height"] <= 1.000001


def test_rejections():
    assert upload(b"broken").status_code == 422
    assert upload(b"%PDF-1.4 invalid").status_code == 422
    assert "Encrypted" in upload(fixture(locked=True)).json()["detail"]
    assert upload(b"x" * (MAX_BYTES + 1)).status_code == 413
    with pdf.open() as doc:
        doc.new_page()
        assert "OCR" in upload(doc.tobytes()).json()["detail"]
        for _ in range(100):
            doc.new_page()
        assert upload(doc.tobytes()).status_code == 422
