# ResearchLens learning guide

## Phase 1 · Boundaries

Start with [the API](../backend/app/main.py) and [the reader](../frontend/src/main.tsx). Vite proxies browser requests to FastAPI during development. The health endpoint reports configuration flags without returning credentials. Python owns the retrieval and answer logic. The browser owns the files, selection and original page view. See the [architecture](phase-1.md) for the intended data flow.

## Phase 2 · Following a passage

[PyMuPDF](../backend/app/ingestion.py) reads words in the PDF's internal order. The extractor inserts spaces and groups words into passages of up to 900 Unicode code points on one page. Offsets refer to this normalized Python string. A code point can occupy two JavaScript UTF-16 units, so the reader uses the returned text and geometry directly. Each line rectangle is rotated into the displayed orientation and divided by page dimensions.

[IndexedDB](../frontend/src/library.ts) saves each File with its extraction and random ID. Restoring the library reads those records locally and opens each original in PDF.js. PDFs with identical names remain separate. Textless pages need OCR and reading order depends on how the PDF was authored.
