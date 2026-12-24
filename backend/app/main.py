from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import answers, comparison, ingestion, retrieval
from .config import settings

app = FastAPI(title="ResearchLens", openapi_url=None if settings().render else "/openapi.json")
app.include_router(ingestion.router)
app.include_router(retrieval.router)
app.include_router(answers.router)
app.include_router(comparison.router)


@app.middleware("http")
async def check_request_size(request: Request, call_next):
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


# CORS wraps request size checks so preflights and error responses work across origins.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings().frontend_origin.rstrip("/")],
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type", "X-ResearchLens-Consent"],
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
