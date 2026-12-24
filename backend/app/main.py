import secrets
from collections import deque
from time import monotonic

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import answers, comparison, ingestion, retrieval
from .config import settings

app = FastAPI(
    title="ResearchLens", openapi_url=None if settings().private_preview else "/openapi.json"
)
app.include_router(ingestion.router)
app.include_router(retrieval.router)
app.include_router(answers.router)
app.include_router(comparison.router)

# One shared preview code and one worker on the free Render service.
recent_requests: deque[float] = deque()


def preview_access(request: Request):
    cfg = settings()
    if not cfg.private_preview:
        return None
    code = cfg.researchlens_access_code.get_secret_value()
    if not (24 <= len(code) <= 128 and code.isascii() and code.isprintable() and " " not in code):
        return JSONResponse({"detail": "Preview access is not configured."}, status_code=503)
    supplied = request.headers.get("authorization", "").encode()
    if not secrets.compare_digest(supplied, f"Bearer {code}".encode()):
        return JSONResponse(
            {"detail": "Enter a valid preview access code."},
            status_code=401,
            headers={"WWW-Authenticate": "Bearer"},
        )
    now = monotonic()
    while recent_requests and recent_requests[0] <= now - 60:
        recent_requests.popleft()
    if len(recent_requests) >= 60:
        return JSONResponse(
            {"detail": "Preview request limit reached. Try again in a minute."},
            status_code=429,
            headers={"Retry-After": "60"},
        )
    recent_requests.append(now)
    return None


@app.middleware("http")
async def request_limits(request: Request, call_next):
    if request.url.path != "/healthz":
        rejection = preview_access(request)
        if rejection is not None:
            rejection.headers["Cache-Control"] = "no-store"
            return rejection
    # The PDF endpoint reads its stream with a separate 10 MiB cap. JSON
    # bodies are buffered by FastAPI, so bound them before parsing.
    limits = {
        "/api/search": 7 * 1024 * 1024,
        "/api/answer": 32768,
        "/api/forget": 1024,
        "/api/compare/evidence": 8 * 1024 * 1024,
        "/api/compare": 256 * 1024,
    }
    limit = limits.get(request.url.path)
    if request.method == "POST" and limit:
        size = request.headers.get("content-length", "")
        if not size.isdecimal() or len(size) > 10:
            return JSONResponse({"detail": "Content length required."}, status_code=411)
        if int(size) > limit:
            return JSONResponse({"detail": "Request too large."}, status_code=413)
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


# CORS wraps access checks so preflights and error responses work across origins.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings().frontend_origin.rstrip("/")],
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-ResearchLens-Consent"],
)


@app.get("/healthz", include_in_schema=False)
def ready():
    return {"status": "ok"}


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError):
    # Validation errors can otherwise echo document text.
    return JSONResponse({"detail": "Invalid request."}, status_code=422)


@app.get("/api/health")
def health():
    cfg = settings()
    return {
        "status": "ok",
        "answers": bool(cfg.gemini_api_key),
        "vectors": bool(cfg.gemini_api_key and cfg.qdrant_url and cfg.qdrant_api_key),
    }
