# ResearchLens

ResearchLens lets you search a set of PDFs, compare what they report and open the original page behind each citation. Keyword search, printed English OCR and side-by-side comparison work with a running API and no provider keys.

[Open the public demo](https://research-lens-flame.vercel.app/) | [Run locally](#run-locally) | [Read the usage guide](docs/usage.md)

![ResearchLens home page with the Choose PDFs button and options to find passages, compare documents, and check citations](docs/screenshots/welcome.png)

## Choose a workflow

| Task | In the workspace | Backend credentials |
| --- | --- | --- |
| Find passages containing relevant terms | Choose **Find passages** and **Keyword**. | None |
| Compare evidence across files | Select two to five PDFs, choose **Compare**, then **Build comparison** using Keyword. | None |
| Ask a question with cited quotations | Choose **Ask** with Keyword search. | `GEMINI_API_KEY` |
| Search by meaning or combine semantic and keyword rankings | Choose **Semantic** or **Hybrid** under **Search options**. | `GEMINI_API_KEY`, `QDRANT_URL`, `QDRANT_API_KEY` |

The browser stores PDFs and extracted pages in IndexedDB. Adding a file sends its bytes to FastAPI for extraction. Cloud search sends the question and uncached passage text to Gemini and stores vectors in Qdrant. Cited answers and optional comparison reviews send the question and up to five excerpts to Gemini. The public demo shares provider quotas across visitors.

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

For cloud features, copy [backend/.env.example](backend/.env.example) to `backend/.env`, set the credentials for your workflow and restart FastAPI. Keep secrets on the backend.

## Compare papers

Run `node scripts/papers.mjs` from the repository root to download the three public evaluation PDFs into `tmp/papers/`. Add all three to the workspace and enter "Compare SQuAD 2.0 test F1 for BERT-Large and RoBERTa" in Keyword comparison mode. Open the cited pages to verify 83.1 on BERT page 7 and 89.8 on RoBERTa page 9. RoBERTa page 8 describes a difference in fine-tuning data that matters when interpreting the scores. [Step-by-step comparison](docs/usage.md#compare-papers)

![ResearchLens comparing three papers, with BERT-Large and RoBERTa scores linked to their source pages](docs/screenshots/comparison.png)

*Three papers selected, two reported scores. Each page link opens the evidence behind that cell.*

![Expanded reader showing the highlighted SQuAD results table on page 9 of RoBERTa beside its extracted passages](docs/screenshots/citation.png)

*Following the 89.8 citation opens Table 6 on page 9. The original table lets you check the metric, model and single-model test split together.*

## Evaluation

On 12 held-out questions about the same three papers, the top five results contained 8 of 11 labelled pages with BM25 and 9 of 11 with either semantic or hybrid search. Across all 34 questions, all 20 displayed quotes matched their cited pages. Only 17 of 27 answerable questions received a supported claim, and the app declined all seven unsupported questions. In the 16 cases where the first quote supported a requested fact, p95 time to that quote was 6.75 seconds against a five-second target. [Results and limitations](docs/phase-7.md) | [Reproduce the evaluation](evaluation/README.md)

## Check the build

In `backend`, run `uv run pytest`. In `frontend`, run `npm test` and `npm run build`. To build the API image from the repository root, run `docker build -t researchlens-api backend`.

For end-to-end tests install Chromium with `npx playwright install chromium` in `frontend` and run `npm run e2e`. To use an installed Edge browser in PowerShell, set `$env:PW_CHANNEL = 'msedge'` first. The tests launch local services on ports 15173 and 18001 with simulated Gemini responses. The public-paper test skips when the three evaluation PDFs are absent.

## Public deployment

1. Create a free Render web service from `main` with root directory `backend`, Dockerfile `./Dockerfile` and health check path `/healthz`. Both `/healthz` and `/api/health` should return HTTP 200 without credentials.
2. Import the repository into Vercel with root directory `frontend`, the Vite preset and `VITE_API_URL` set to the Render HTTPS origin without a trailing slash or `/api`. Set `FRONTEND_ORIGIN` on Render to the exact production Vercel origin, including `https://`.
3. Configure `GEMINI_API_KEY` on Render for generation. Add `QDRANT_URL` and `QDRANT_API_KEY` on Render to enable cloud search. Keep credentials out of Vite variables. Redeploy and try uploading and searching a public PDF in a fresh browser session.

Everyone has the same features. The API is public and applies no request rate limits. Visitors share the project's provider quotas. If Gemini quota runs out, keyword search, PDF reading and local comparisons remain available. Use public PDFs only and clear your library on shared devices.

To check cross-origin access locally, run `npx playwright test --config preview/playwright.config.ts` in `frontend`. This uses isolated ports and simulated model responses.

## Documentation

- [Usage guide](docs/usage.md) covers upload limits, scanned PDFs, keyboard controls, cloud indexing and model fallback.
- [Architecture and data flow](docs/phase-1.md) explains where files, passages and vectors go.
- [Learning guide](docs/learning-guide.md) traces a passage from extraction through retrieval and citation checking.
- [Project plan](ResearchLens.md), [progress log](docs/progress.md) and [engineering issue log](docs/issues.md) record the original goals, implementation decisions and checks.
