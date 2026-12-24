# Phase 7 evaluation

Use the [results](../docs/phase-7.md) for this run. The [question file](questions.json) lists the three public arXiv revisions, reference answers, and one-based PDF pages. T stands for Transformer, B for BERT and R for RoBERTa. The development set contains Q01–Q22. Q23–Q34 are held out by question, on the same documents. An empty evidence list marks an unsupported question.

## Reproduce the measurements

Follow the root [setup instructions](../README.md#run-locally). Run `node scripts/papers.mjs` from the repository root. Use only the three unmodified public papers. The scripts read them from `tmp/papers/`.

In `backend`, the following commands measure local extraction, BM25 and comparison retrieval. No API key is needed.

```sh
uv run python -m app.benchmark fixed
uv run python -m app.benchmark sentence
uv run python -m app.benchmark paragraph
```

For semantic and hybrid results, first confirm free quota and consent to send the public questions and passage text to Gemini. Run `uv run python -m app.benchmark_vectors --live` once. Completed batches are reused from `tmp/phase7-vectors/`. Models, dimensions, text and query/document roles determine cache identity. Only the evaluation scripts use this cache. Each run below builds an isolated in-memory Qdrant index and makes no network calls.

```sh
uv run python -m app.benchmark fixed --vectors
uv run python -m app.benchmark sentence --vectors
uv run python -m app.benchmark paragraph --vectors
```

Choose the development configuration by page recall, breaking ties in favour of the existing sentence boundaries. Freeze the settings before adding `--split heldout` to each command for the final comparison. Keep future tuning separate from this published split.

In `frontend`, run `npm run build` and `npx playwright test --config bench/playwright.config.ts`. Install Chromium or set `PW_CHANNEL=msedge` in the shell. The benchmark uses a production preview and a separate local API. It measures the upload screen, reopening the saved library without HTTP caching, and alternating between two score citations. No live Gemini calls are made by default.

To measure live answers, confirm free quota first. In PowerShell run the commands below from `frontend`. The app sends only the benchmark questions and up to five public excerpts per request. The test waits at least 12.5 seconds between answer requests. Actual provider quotas and timings vary.

```powershell
$env:PHASE7_LIVE = 'yes'
npx playwright test --config bench/playwright.config.ts -g "live public"
Remove-Item Env:PHASE7_LIVE
```

Each completed browser case is saved under `tmp/phase7/Q*.json` and skipped on subsequent runs. Move prior results aside before a fresh run or changing questions, models or code. Check errors before resuming an interrupted run. Never commit these raw files, vectors, credentials or PDFs.

## Score the live run

From `backend`, run `uv run python -m app.answer_audit` and save the printed JSON lines as a UTF-8 review file. It checks each visible citation against the original PDF number, filename, page and extracted text. Read every quotation in the local browser records alongside the question and the original passage. Replace each null in `supported` with true if that quotation directly substantiates at least one requested fact in context, otherwise false. Preserve order. A table row may support one value without answering an entire comparison. Matching the reference page alone is insufficient. A secondary passage may substantiate a claim even when its page differs from the primary label.

To recompute the published counts without API access or PDF downloads, run `uv run python -m app.answer_audit --review ../evaluation/answers.jsonl`. Substitute your own completed review file to score a new run. Explicit refusals, withheld output and provider errors are separate outcomes. A response that supplies no supported claim cannot pass the five-second target on an answerable question.
