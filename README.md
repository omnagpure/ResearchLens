# ResearchLens

ResearchLens helps readers search and compare PDFs, from manuals and agreements to reports and research papers. Each citation opens the original page. See the [Phase 7 performance report](docs/phase-7.md) and [benchmark instructions](evaluation/README.md). The previous implementation is preserved at `phase4-before-python`.

[Open ResearchLens](https://research-lens-flame.vercel.app/) and choose a public PDF to try it. No sign-in is required.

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

Adding a PDF sends its bytes to FastAPI for extraction. The browser saves each PDF and its extracted pages in IndexedDB until you remove it, clear the library or clear site data. Use public, non-sensitive documents. Limits are five files, 10 MiB and 100 pages per file, 30 MiB and 250 pages overall, and a million extracted characters. Printed English scans and PDFs containing both text and scanned pages are supported.

### Scanned PDFs

Upload normally. The API uses PyMuPDF and Tesseract for likely scans. The locked [English language data](https://pypi.org/project/tessdata.fast-eng/) installs with `uv sync --frozen`. OCR runs on the FastAPI machine and uses no Gemini quota. You can still choose cloud search or generation separately.

The library shows the current page and whether OCR is running. **Cancel pending files** stops the upload queue and the server can finish the current page before stopping. Reopening a saved document reuses its extraction. If you added a mixed file before OCR was introduced, remove it and add it again from the original PDF to read previously skipped pages.

Look for **OCR** in results, citations and the viewer. Check quotes and scores against the highlighted scan. Handwriting, low-resolution images, non-English text, complex tables and multi-column reading order may be unreliable. A scan with a substantial existing text layer can bypass OCR. Blank pages are skipped.

For end-to-end tests install Chromium with `npx playwright install chromium` in `frontend` and run `npm run e2e`. To use an installed Edge browser in PowerShell, set `$env:PW_CHANNEL = 'msedge'` first. The tests launch local services on ports 15173 and 18001 with simulated Gemini responses. The public-paper test skips when the three evaluation PDFs are absent.

## Your documents

From the upload screen, choose **Find passages**, **Compare documents** or **Check citations** for a short guide. Drop your PDFs into the window or choose them from your device.

On desktop, use **Open reader** to view a PDF alongside search results. On smaller screens, switch between **Files**, **Find** and **Reader**. Check a file to include it in searches. Click its name to read it without changing the selection. Open a citation to jump to the highlighted passage. Use the percentage button to return to page width.

On desktop, **Expand reader** puts the original PDF beside its extracted passages. Press `Esc` to return to the conversation. Toggle **Highlight passage** to view the original without colored overlays. Opening a citation turns highlighting back on.

The conversation keeps up to ten searches or comparisons in memory. Expand an earlier question to see its evidence. Each question runs independently. Changing the document selection, reloading or choosing **Clear history** clears the conversation. The browser retains saved PDFs and the chosen theme.

Use `/` outside an input to focus the question box, `Enter` to submit, `Shift+Enter` for a new line, `Esc` to return from evidence and `?` for shortcuts. If a search stalls, select **Cancel** to keep the question, then **Retry** or switch to **Keyword** (BM25).

## Search

BM25 works with no keys. To enable remote semantic and hybrid search, copy `backend/.env.example` to `backend/.env` and set `GEMINI_API_KEY`, `QDRANT_URL` (HTTPS cluster URL) and `QDRANT_API_KEY`. Restart FastAPI. Use only free quotas. Keep credentials out of Vite and Git.

Search with Gemini sends selected, uncached passages and the question to the [Gemini embedding API](https://ai.google.dev/gemini-api/docs/embeddings). Qdrant stores vectors and opaque IDs in `researchlens_gemini2_768_v1`. Removing a document queues vector deletion, with retry on reload. Clearing site data directly cannot delete remote vectors.

FastAPI sends up to 64 texts per batch. It starts the next batch as soon as the previous one is saved. Larger libraries may reach Gemini quota sooner. Cancel and retry with the same library to reuse completed batches.

After downloading the evaluation papers run `uv run python -m app.evaluate` from `backend` to check BM25 against the labelled pages.

After uploading public PDFs, open **Search options**, expand **Prepare for hybrid search** and choose **Prepare selected PDFs** to index the selection while reading. Hybrid search reuses completed batches. **Search timing** shows end-to-end and backend durations, queue time, embedding work, and vector storage/query time. Overlapping batch work is summed, so the stages can exceed wall time. **Answer timing** shows the time to the stream start event and the remaining time to receive a verified result.

To repeat the live answer benchmark with the downloaded public evaluation papers, run `uv run python -m app.benchmark_answers` from `backend`. It sends the first five evaluation questions and their BM25-selected excerpts to both configured models, uses Gemini quota, and reports latency and citation counts with model switching disabled.

## Cited answers

Set `GEMINI_API_KEY` in `backend/.env` and restart the API. BM25 plus **Ask** works independently of Qdrant. Cited answers default to `gemini-3.5-flash-lite`. Set `GEMINI_ANSWER_MODEL` to override it. Confirm that your project has free access to the selected [Flash model](https://ai.google.dev/gemini-api/docs/pricing) before using it. The application does not provision accounts or manage provider billing.

Enter a question in **Ask** mode and press Enter. Matching passages appear while Gemini prepares the cited answer. Choose **Find passages** for search alone. **Search options** lets you switch from keyword retrieval to semantic or hybrid retrieval. The API sends the question and up to five excerpts to Gemini. The browser receives checked quotations over SSE. Click a citation to open the original passage. Changing the selection clears the answer. Cancelling a request cannot recall data already sent.

Comparison reviews use `GEMINI_FLASH_MODEL`, which defaults to `gemini-3.8-flash`. On a Gemini HTTP 429, the server tries the next configured backup, skipping duplicate model IDs and using the same API key and excerpts. The result identifies the backup model when one is used. Set `GEMINI_FALLBACK_MODELS` in `backend/.env` to a comma-separated list of compatible model IDs, or leave the value empty to disable switching. Restart FastAPI after changing settings.

The server skips rate-limited models for Google's suggested wait, or 62 seconds if unspecified. It rechecks daily and zero quotas after an hour. Each API process remembers these cooldowns until expiry or restart. The next request prefers the primary model once its cooldown expires. Switching and transient retries share a maximum of three attempts within 45 seconds. A timed-out generation attempt can switch to a configured backup after 20 seconds. Each attempt can consume quota. Check [your project's limits](https://aistudio.google.com/rate-limit) and [pricing](https://ai.google.dev/gemini-api/docs/pricing) before use. Shared limits may affect all models. Embeddings stay on `gemini-embedding-2`. BM25 and local comparison remain available without Gemini.

From `backend`, run `uv run python -m app.demo` for the offline public-paper check. It uses fixed sentence selections. The optional `uv run python -m app.demo --live` sends the two public questions and their retrieved excerpts to Gemini and uses API quota. Expect the BERT corpus sizes on PDF page 5 and a refusal to rank the papers on MMLU.

## Compare documents

Select at least two PDFs, choose **Compare** and enter a shared topic such as “Compare the cancellation fees.” Choose **Build comparison** to read the excerpts side by side. Open a page link to check the full text. The table shows structured metrics when available.

### Compare papers

1. Select two to five PDFs, choose **Compare** and keep **Keyword** for a local comparison without API keys. For PDFs saved before Phase 5, remove and re-add them from your original files to extract table positions.
2. Name the dataset, split, metric and models. With the three public papers, try “Compare SQuAD 2.0 test F1 for BERT-Large and RoBERTa” and choose **Build comparison**.
3. Follow a page link to check a value or inspect the excerpts below the table. **Missing** means the selected excerpts did not establish that value. A new question collapses the previous comparison. Changing the selected papers clears it.

BERT-Large reports 83.1 on PDF page 7 and RoBERTa reports 89.8 on page 9. RoBERTa page 8 describes different fine-tuning data, so the 6.7-point gap cannot be attributed to masking alone. The Transformer paper has no supported score for this question.

**Review with Gemini** optionally sends the question and up to five excerpts to Gemini Flash to fill gaps. The local table stays available if review fails. Semantic and hybrid retrieval use the separate cloud search settings above.

After downloading the papers, run `uv run python -X utf8 -m app.compare_demo` in `backend` to check [Q08](evaluation/questions.json) offline. Adding `--live` sends the public question and excerpts to Gemini and uses API quota.

## Public deployment

1. Create a free Render web service from `main` with root directory `backend`, Dockerfile `./Dockerfile` and health check path `/healthz`. Both `/healthz` and `/api/health` should return HTTP 200 without credentials.
2. Import the repository into Vercel with root directory `frontend`, the Vite preset and `VITE_API_URL` set to the Render HTTPS origin without a trailing slash or `/api`. Set `FRONTEND_ORIGIN` on Render to the exact production Vercel origin, including `https://`.
3. Configure `GEMINI_API_KEY` on Render for generation. Add `QDRANT_URL` and `QDRANT_API_KEY` on Render to enable cloud search. Keep credentials out of Vite variables. Redeploy and try uploading and searching a public PDF in a fresh browser session.

Everyone has the same features. The API is public and applies no request rate limits. Visitors share the project's provider quotas. If Gemini quota runs out, keyword search, PDF reading and local comparisons remain available. Use public PDFs only and clear your library on shared devices.

To check cross-origin access locally, run `npx playwright test --config preview/playwright.config.ts` in `frontend`. This uses isolated ports and simulated model responses.
