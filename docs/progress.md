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

There were no Gemini or Qdrant Cloud credentials in the project environment. Live model behavior, remote indexing, quota usage and provider latency are unverified. Docker was unavailable for a local image build. No services were provisioned or deployed. Phase 5 has not started.
