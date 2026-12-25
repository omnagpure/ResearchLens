# Architecture and budget

| Responsibility | Technology |
| --- | --- |
| Library, local storage and reader | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, IndexedDB and PDF.js |
| API, PDF extraction and orchestration | Python, FastAPI, PyMuPDF and a custom pipeline |
| Retrieval | Gemini Embedding API, Qdrant Cloud, BM25 and reciprocal rank fusion |
| Answers | Gemini Flash, server-side citation checks and server-sent events |
| Validation | Pytest, Vitest and Playwright |
| Delivery | Docker and GitHub Actions. Vercel serves the frontend and Render hosts FastAPI. |

The budget is ₹0. Keep provider credentials in backend environment variables. The [Gemini free tier](https://ai.google.dev/gemini-api/docs/pricing) is quota-limited. Use public, non-sensitive material under the [unpaid service terms](https://ai.google.dev/gemini-api/terms). Do not enable billing or switch to a paid fallback.

## Follow a document

```mermaid
flowchart LR
    Browser["React reader and IndexedDB"] -->|PDF bytes| API["FastAPI and PyMuPDF"]
    API -->|Passages and page coordinates| Browser
    Browser -->|Question and selected passages| API
    API -->|Optional embeddings or generation| Gemini
    API -->|Store or query vectors| Qdrant
    API -->|Ranked hits or checked citations| Browser
```

FastAPI extracts native text and runs English OCR on likely scanned pages. The browser saves the original PDF and extraction in IndexedDB. When the reader opens a citation, PDF.js uses the saved page and coordinates to highlight the passage.

Keyword retrieval and comparison run on the API host. With cloud search enabled, Gemini embeds the question and uncached passages. Qdrant stores vectors with opaque IDs. With generation enabled, Gemini receives the question and up to five excerpts. The API checks returned selections against the supplied evidence before streaming results to the browser.

Removing a file through the app queues its remote vectors for deletion. Clearing browser site data directly can leave vectors in Qdrant. See the [usage guide](usage.md) for indexing and cleanup and the [deployment instructions](../README.md#public-deployment) for origins, credentials and health checks.
