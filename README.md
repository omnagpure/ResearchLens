# ResearchLens

ResearchLens helps readers check answers against the original pages of selected research papers. The Python migration is in progress. The previous working app is preserved at `phase4-before-python`.

## Run locally

Use Python 3.13 with uv and Node.js 22.18 or later. Run these commands from the repository root in two terminals.

```sh
cd backend
uv sync --frozen
uv run uvicorn app.main:app --reload
```

```sh
cd frontend
npm ci
npm run dev
```

Open the Vite URL. The development server forwards `/api` to port 8000. Check the service at http://127.0.0.1:8000/api/health and the API schema at http://127.0.0.1:8000/docs.

## Check the build

In `backend`, run `uv run pytest`. In `frontend`, run `npm test` and `npm run build`. To build the API image from the repository root, run `docker build -t researchlens-api backend`.

[Project plan](ResearchLens.md) · [Architecture](docs/phase-1.md) · [Progress](docs/progress.md) · [Learning guide](docs/learning-guide.md) · [Evaluation questions](evaluation/questions.json)

Run `node scripts/papers.mjs` from the repository root to download the three public evaluation papers to the ignored `tmp/papers/` directory.
