# ResearchLens

ResearchLens helps readers check answers against the original pages of selected research papers. The migration to Python covers Phases 1–4. The previous implementation is preserved at `phase4-before-python`.

## Run locally

Use Python 3.13 with uv and Node.js 22.18 or later. Run these commands from the repository root in two terminals.

```sh
cd backend
uv sync --frozen
uv run uvicorn app.main:app --port 8010 --reload
```

```sh
cd frontend
npm ci
npm run dev
```

Open the Vite URL. The development server forwards `/api` to port 8010. Check the service at http://127.0.0.1:8010/api/health and the API schema at http://127.0.0.1:8010/docs.

## Check the build

In `backend`, run `uv run pytest`. In `frontend`, run `npm test` and `npm run build`. To build the API image from the repository root, run `docker build -t researchlens-api backend`.

[Project plan](ResearchLens.md) · [Architecture](docs/phase-1.md) · [Progress](docs/progress.md) · [Learning guide](docs/learning-guide.md) · [Evaluation questions](evaluation/questions.json)

Run `node scripts/papers.mjs` from the repository root to download the three public evaluation papers to the ignored `tmp/papers/` directory.

## PDF library

Adding a PDF sends its bytes to FastAPI for extraction. The browser saves each PDF and its extracted pages in IndexedDB until you remove it, clear the library or clear site data. Use public, non-sensitive papers. Limits are five files, 10 MiB and 100 pages per file, 30 MiB and 250 pages overall, and a million extracted characters. Scans require OCR.

For end-to-end tests install Chromium with `npx playwright install chromium` in `frontend` and run `npm run e2e`. The tests launch isolated local services on ports 15173 and 18001.

## Search

BM25 works with no keys. To enable remote semantic and hybrid search, copy `backend/.env.example` to `backend/.env` and set `GEMINI_API_KEY`, `QDRANT_URL` (HTTPS cluster URL) and `QDRANT_API_KEY`. Restart FastAPI. Use only free quotas. Keep credentials out of Vite and Git.

Search with Gemini sends selected, uncached passages and the question to the [Gemini embedding API](https://ai.google.dev/gemini-api/docs/embeddings). Qdrant stores vectors and opaque IDs in `researchlens_gemini2_768_v1`. Removing a paper queues vector deletion, with retry on reload. Clearing site data directly cannot delete remote vectors.

After downloading the evaluation papers run `uv run python -m app.evaluate` from `backend` to check BM25 against the labelled pages.

## Cited answers

Set `GEMINI_API_KEY` in `backend/.env` and restart the API. BM25 plus **Ask Gemini Flash** works independently of Qdrant. The default generation model is `gemini-3.8-flash`. Confirm that your project has free access to the selected [Flash model](https://ai.google.dev/gemini-api/docs/pricing) before using it. The application does not provision accounts or manage provider billing.

Search, expand **Preview the evidence**, then choose **Ask Gemini Flash**. The API sends the question and up to five excerpts to Gemini. The browser receives checked quotations over SSE. Click a citation to open the original passage. Changing the selection clears the answer. Cancelling a request cannot recall data already sent.

From `backend`, run `uv run python -m app.demo` for the offline public-paper check. It uses fixed sentence selections. The optional `uv run python -m app.demo --live` sends the two public questions and their retrieved excerpts to Gemini and uses API quota. Expect the BERT corpus sizes on PDF page 5 and a refusal to rank the papers on MMLU.

The current build is for local evaluation. Public deployment, authentication and shared rate limits are outside Phase 4.
