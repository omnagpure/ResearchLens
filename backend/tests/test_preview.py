import pytest
from fastapi.testclient import TestClient

from app import main
from app.config import Settings


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    # Existing deployments can still have the retired variable set.
    monkeypatch.setenv("RESEARCHLENS_ACCESS_CODE", "obsolete-preview-setting")
    cfg = Settings(_env_file=None, gemini_api_key="test", qdrant_url="", qdrant_api_key="")
    monkeypatch.setattr(main, "settings", lambda: cfg)
    return TestClient(main.app)


def test_public_health_without_request_quota(client):
    assert client.get("/healthz").json() == {"status": "ok"}
    for _ in range(61):
        response = client.get("/api/health")
        assert response.status_code == 200
        assert response.json() == {"status": "ok", "answers": True, "vectors": False}
        assert response.headers["cache-control"] == "no-store"


def test_public_requests_still_validate_inputs(client):
    for route in ("search", "compare/evidence", "answer", "compare", "forget"):
        response = client.post("/api/" + route, json={})
        assert response.status_code == 422
        assert response.headers["cache-control"] == "no-store"
