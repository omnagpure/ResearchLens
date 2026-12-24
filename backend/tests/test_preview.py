import pytest
from fastapi.testclient import TestClient

from app import answers, main
from app.config import Settings

CODE = "test-only-code-for-preview-fixture"
AUTH = {"Authorization": "Bearer " + CODE}


@pytest.fixture
def preview(monkeypatch):
    cfg = Settings(_env_file=None, render=True, researchlens_access_code=CODE)
    monkeypatch.setattr(main, "settings", lambda: cfg)
    monkeypatch.setattr(answers, "settings", lambda: cfg)
    monkeypatch.setattr(answers, "recent", {})
    monkeypatch.setattr(main, "recent_requests", main.deque())
    return TestClient(main.app)


def test_render_requires_a_configured_code(preview, monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    for code in ("", "short", "embedded space" * 3):
        monkeypatch.setenv("RESEARCHLENS_ACCESS_CODE", code)
        cfg = Settings(_env_file=None)
        monkeypatch.setattr(main, "settings", lambda cfg=cfg: cfg)
        assert preview.get("/healthz").json() == {"status": "ok"}
        assert preview.get("/api/health", headers=AUTH).status_code == 503


def test_preview_protects_all_routes_before_body_parsing(preview):
    for route in ("extract", "search", "compare/evidence", "answer", "compare", "forget"):
        response = preview.post("/api/" + route, content=b"invalid")
        assert response.status_code == 401
        assert response.headers["cache-control"] == "no-store"
    assert preview.get("/api/health", headers={"Authorization": "Bearer other"}).status_code == 401
    assert preview.get("/api/health", headers=AUTH).status_code == 200
    assert preview.get("/docs").status_code == 401


def test_shared_preview_limits_and_expiry(preview, monkeypatch):
    monkeypatch.setattr(main, "monotonic", lambda: 1)
    for i in range(60):
        assert preview.get("/api/health", headers=AUTH).status_code == 200
    assert preview.get("/api/health", headers=AUTH).status_code == 429
    assert preview.get("/healthz").status_code == 200
    monkeypatch.setattr(main, "monotonic", lambda: 61)
    assert preview.get("/api/health", headers=AUTH).status_code == 200
    for i in range(5):
        answers.limit(str(i))
    with pytest.raises(answers.HTTPException) as exc:
        answers.limit("another")
    assert exc.value.status_code == 429
