# Architecture and budget

| Responsibility | Technology |
| --- | --- |
| Library, local storage and reader | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, IndexedDB and PDF.js |
| API, PDF extraction and orchestration | Python, FastAPI, PyMuPDF and a custom pipeline |
| Retrieval | Gemini Embedding API, Qdrant Cloud, BM25 and reciprocal rank fusion |
| Answers | Gemini Flash, server-side citation checks and server-sent events |
| Validation | Pytest, Vitest and Playwright |
| Delivery | Docker and GitHub Actions. Vercel and Render Free are Phase 8 targets. |

The budget is ₹0. Keep provider credentials in backend environment variables. The [Gemini free tier](https://ai.google.dev/gemini-api/docs/pricing) is quota-limited. Use public, non-sensitive material under the [unpaid service terms](https://ai.google.dev/gemini-api/terms). Do not enable billing or switch to a paid fallback.

IndexedDB holds the original PDFs on the reader's device. Extraction requires sending file bytes to FastAPI. Cloud embedding requires separate consent to send selected text and questions to Gemini and store vectors in Qdrant. The generation step should receive at most five selected passages. Keep filenames, PDF coordinates and chat history out of model prompts.

Plan for [Render cold starts and ephemeral storage](https://render.com/docs/free) and [Qdrant Free inactivity limits](https://qdrant.tech/documentation/cloud/create-cluster/). Keep a local copy of the source documents so indexes can be rebuilt. Check actual quotas and provision services only at deployment.
