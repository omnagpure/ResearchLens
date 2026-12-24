# Migration progress

The original four phases and their measurements are preserved in [the previous release](https://github.com/omnagpure/ResearchLens/tree/phase4-before-python). They describe a different implementation.

## Phase 1 · Workspace

Split the reader and API into frontend and backend projects. Added locked dependencies, health reporting, a Dockerfile, a test workflow, Tailwind and a shadcn/ui button. Removed the Worker and local encoder pipeline. The reader is available while search and generation are being replaced.

One API test and six reader tests passed. The TypeScript and Vite build passed with a bundle size warning. Docker is unavailable on this machine. No service was provisioned.

## Phase 2 · PDF ingestion

The three public papers produced 52, 84 and 64 passages respectively, covering 44 pages. Checked the page offsets and presence of highlight regions for all 200 passages. Sorting by vertical position mixed the two columns in BERT. Preserving the PDF's internal order restored the complete corpus sentence on page 5.

Six API tests and three Vitest tests passed. Headless Edge passed a Playwright check covering the real extraction API, PDF.js highlighting, IndexedDB restoration without a second upload and deletion after reload. The production build passed with the existing bundle warning.

## Phase 3 · Retrieval

BM25 matched 9 of 11 labelled document and page pairs in the top five across eight supported questions. Q01 missed the Transformer hardware page. Q08 found two of three labelled pages. Q05 ranked BERT page 5 fourth. Excluding BERT removed it from the rankings.

Ten Pytest, four Vitest and two Playwright tests passed. The production build passed with a size warning. The semantic tests used real in-memory Qdrant and simulated vectors. The Gemini request and quota tests used a mock HTTP transport. No cloud keys were configured, so live vector quality and free-tier usage remain unmeasured.

## Phase 4 · Grounded answers

The offline public-paper demo used 5,859 prompt bytes for Q05 and 4,952 for Q09. All five retrieved excerpts fit in each case. The fixed selection for Q05 resolved to BERT page 5 and verified BooksCorpus (800M words) and English Wikipedia (2,500M words). The Q09 fixture declined the unsupported MMLU ranking with no citations.

All 21 Pytest tests, six Vitest tests and three Playwright tests passed locally. Headless Edge exercised an SSE answer, citation navigation and a refusal against FastAPI with a simulated Gemini response. TypeScript, Vite and Ruff passed. Vite reported a 765 kB main bundle. The test suite reported a Starlette test client deprecation and the expected local Qdrant index warning.

There were no Gemini or Qdrant Cloud credentials in the project environment. Live model behavior, remote indexing, quota usage and provider latency are unverified. Docker was unavailable for a local image build. No services were provisioned or deployed.

## Phase 5 · Cross-document analysis

The reader now compares two to five selected papers. Each populated cell links to its source passage. An optional Gemini review can supply missing details. Pairwise notes distinguish different evaluation settings, missing evidence, study design differences and possible disagreements.

The [offline Q08 demo](../backend/app/compare_demo.py) selected five excerpts from 200 passages across three papers. All five fit in a 5,945-byte prompt. The comparison covered all three labelled pages. Ordinary BM25 search still found two of those pages and 9 of 11 labelled pages overall.

| Paper | SQuAD 2.0 test F1 | Evidence |
| --- | --- | --- |
| Transformer | Missing | No supported result in the excerpts |
| BERT-Large | 83.1 | PDF page 7, Table 3 |
| RoBERTa | 89.8 | PDF page 9, Table 6 |

RoBERTa page 8 describes SQuAD-only fine-tuning and BERT's additional QA data. The 6.7-point difference cannot isolate the effect of masking.

All 38 Pytest, 9 Vitest and 5 Playwright tests passed locally. Headless Edge opened both highlighted score tables and the training-data passage, verified that Q09 produced no MMLU ranking, and exercised recovery after a simulated provider failure. The Phase 4 offline demo, Ruff lint and formatting checks, TypeScript and Vite passed. Vite warned about the 772 kB main bundle. Pytest reported the Starlette test client deprecation and the in-memory Qdrant index warning.

Automated tests used simulated Gemini responses and embeddings with in-memory Qdrant. Docker was unavailable. No deployment or Phase 6 work was performed.

### Live follow-up · 24 December 2026

On commit `8c6eec6`, live Gemini Flash reviews passed Q08 and Q09 after manual retries. Gemini embeddings and Qdrant Cloud processed all 200 public passages with delays added in the test harness. Subsequent queries reused the passage vectors. Cleanup left zero test vectors.

### Automatic retries and embedding pacing

The application now paces embedding requests and retries transient Gemini failures. In one live run per method, indexing 200 passages and returning the first hybrid search results took 145.09 seconds with manual pacing and 135.77 seconds with automatic pacing, a reduction of 9.32 seconds (6.4%). The automatic run had no HTTP 429 responses. Subsequent queries reused the vectors, and cleanup removed all 200 test vectors.

All 51 Pytest, 9 Vitest and 5 Playwright tests passed locally, along with Ruff, TypeScript and the production build. Simulated provider tests verified successful recovery. Live Flash reviews exhausted their retries during provider errors and timeouts. The [engineering issue log](issues.md) records both outcomes.

## Phase 6 · Frontend and integration

The desktop workspace now places conversation and evidence side by side with a collapsible library. Smaller screens switch between Library, Chat and Evidence while retaining reading position. The viewer supports 100–250% zoom. Other additions include light and dark themes, keyboard shortcuts, a ten-question session history and search progress with cancellation and retry.

The mobile browser test at 390 × 844 uploaded all three public papers, excluded the Transformer, checked a cited BooksCorpus answer and compared BERT-Large with RoBERTa. The comparison showed 83.1 and 89.8. Opening the second score displayed the highlighted passage on page 9. Returning from Chat preserved the page, 125% zoom and scroll offset. Reopening the same citation after scrolling away brought the highlight back into view. At 320 × 640 a failed upload stayed visible while the readable PDF remained searchable.

All 51 Pytest, 9 Vitest and 9 Playwright tests passed locally. Ruff checks, formatting, TypeScript and the production build passed. Vite warned about the 783 kB main JavaScript bundle. Pytest reported the Starlette test client deprecation, a local Qdrant index warning and a cache write warning.

Headless Edge used desktop and mobile viewport sizes with the local FastAPI server. Gemini answers were simulated. A delayed browser route exercised cancellation while zooming the PDF, followed by a simulated outage and a successful BM25 retry. No live provider checks, physical phone testing, deployment or Phase 7 evaluation were performed.

## Phase 6.5 · Interface refinements

Updated the upload page, light and dark themes, document thumbnails, question history, search previews and citation links. Added three quick guides, an expanded desktop reading view and a highlight toggle. The search and comparison APIs stayed unchanged.

All 51 Pytest, 9 Vitest and 11 Playwright tests passed locally. TypeScript, Vite, Ruff lint and formatting passed. Vite warned about the 791 kB JavaScript bundle. Pytest reported the existing Starlette deprecation and local Qdrant index warning.

Headless Edge checked the upload page from 320 to 1440 pixels wide. At 390 × 844 the comparison score row for BERT and RoBERTa initially appeared partly behind the composer. After adjusting spacing, the browser test verified the row was visible before scrolling. The desktop check verified a highlighted citation remained in view after expanding the reader. Tests used simulated Gemini responses and browser viewport sizes. No physical phone or live provider testing was performed.

### Phase 6.5 follow-up · Header and dark theme

The header now provides guide access from both the library and workspace. Dark mode uses charcoal surfaces and blue accents, including the upload artwork. Thin dividers and underlined tabs replace rounded panels. All 9 Vitest and 11 Playwright tests passed, including keyboard focus after closing the guide, header visibility at 320–1440 pixels and reduced-motion theme switching. TypeScript and Vite passed with a 790 kB bundle warning.

## Phase 6.6 · Scanned PDF support

Selective English OCR runs on the FastAPI host. The local app streamed four progress records for a synthetic four-page file, kept the first page native and recognized the remaining three scans. In a separate single run, an image-only copy of BERT page 5 yielded five passages with highlights in 1.11 seconds. BooksCorpus, 800M, English Wikipedia and 2,500M were present. This one-page check does not measure overall accuracy or typical latency.

Tests initially found clipping and misplaced highlights at 90 and 270 degrees. Flattening the rotation of the temporary page before OCR fixed the synthetic fixtures at 0, 90, 180 and 270 degrees. Additional checks covered a native footer, failure isolation, cancellation between pages, chunked transport and interrupted uploads.

Headless Edge used real OCR and a simulated Gemini answer to cite 240 volunteers on a scanned page, opened its highlight, restored the PDF without another upload and compared a scanned 80 F1 score with a native 86 F1 score. The three public text PDFs still yielded 200 passages with BM25 finding 9 of 11 labelled pages in the top five. Offline answer and comparison demos passed.

All 59 Pytest, 11 Vitest and 12 Playwright tests passed. Ruff lint and format checks, TypeScript and Vite passed. The existing Starlette and local Qdrant warnings remain. Vite reported a 792 kB main bundle. Live Gemini, deployment resource limits and broader recognition accuracy were not tested.

## Phase 7 · Testing and performance

The [evaluation](phase-7.md) covers 34 public-paper questions with 12 held out. Fixed, sentence and paragraph boundaries tied on held-out hybrid recall at 9/11 pages. Semantic search also found 9/11 and BM25 found 8/11. Retained the existing sentence boundaries. Live embeddings used an isolated local Qdrant index.

All 20 displayed quotes matched their cited PDF pages and 19 directly supported requested facts. Gemini Flash-Lite answered after the primary model reached its limit. The app correctly refused all seven unsupported questions but returned supported material for only 17/27 answerable questions. Supported first quotes took 3.44 seconds at the median and 6.75 seconds at p95. The five-second target was missed. Cold workspace load, ranking and highlighting met their p95 targets.

PDF.js now loads on demand. The initial script fell from 794 to 309 kB. Updated the browser checks for the carbon-black default and remembered theme, and kept browser worker configuration out of Node. All 69 Pytest, 11 Vitest and 13 Playwright regression tests passed, as did Ruff checks, TypeScript, Vite and both offline demos. Pytest still reports the Starlette test client deprecation and the local Qdrant payload-index warning. No deployment was performed.

## Public access

The Vercel interface opens directly to the workspace. The Render API accepts requests without an access code. All visitors can use the same features and share provider quotas. Removed request counters and embedding pacing. Kept upload and request size checks, consent for cloud processing, Gemini retries and model fallback.

Local checks passed with 72 Pytest tests, 11 Vitest tests, 13 workspace browser tests and one cross-origin browser test. The cross-origin test uploaded a PDF, searched it, received a simulated Gemini answer and restored the workspace after reload without an authorization header. Ruff, TypeScript and Vite passed.
