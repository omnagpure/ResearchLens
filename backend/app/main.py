from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import ingestion, retrieval
from .config import settings

app = FastAPI(title="ResearchLens")
app.include_router(ingestion.router)
app.include_router(retrieval.router)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings().frontend_origin],
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type", "X-ResearchLens-Consent"],
)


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
