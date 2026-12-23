# ResearchLens learning guide

## Phase 1 · Boundaries

Start with [the API](../backend/app/main.py) and [the reader](../frontend/src/main.tsx). Vite proxies browser requests to FastAPI during development. The health endpoint reports configuration flags without returning credentials. Python owns the retrieval and answer logic. The browser owns the files, selection and original page view. See the [architecture](phase-1.md) for the intended data flow.
