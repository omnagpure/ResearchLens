# ResearchLens — Multi-Document RAG

**Goal** — Help readers ask questions about their own PDFs, compare findings across documents and verify each claim against the original page.

**Status** — [Phase 7 evaluation completed](docs/phase-7.md). [Public demo](https://research-lens-flame.vercel.app/). The hosting budget is ₹0. See the [stack and data handling plan](docs/phase-1.md).

## How it works

1. The reader uploads multiple PDFs and selects which documents to search.
2. FastAPI extracts text with PyMuPDF and records page locations for each passage.
3. Keyword search ranks the selected documents by default. Readers can also choose semantic or hybrid retrieval when cloud search is configured.
4. Gemini selects supporting sentences for answers. For comparisons, the API builds a cited table from each paper’s evidence and flags gaps or differing study conditions. Readers can request a Gemini review to fill missing details.
5. Each citation shows the filename, PDF page number and supporting passage. Clicking it opens the original page with the passage highlighted.

**Example question** — “Which papers tested their models on the same dataset, and which reported the highest accuracy?”

The answer should list each paper’s dataset, evaluation split, metric and result, with a citation for each finding. If the evaluation conditions differ or are missing, explain why a ranking would be misleading.

## Development phases

These are the original milestones and acceptance criteria. The [progress log](docs/progress.md) records completed checks, and the [README](README.md) describes the current application.

### Phase 1 — Planning and setup

- Agree on a project location and GitHub repository before creating the workspace.
- Choose the stack and verify that hosting, embeddings and answer generation can run within free limits.
- Select three public PDFs and prepare ten questions with known supporting pages, including questions the documents cannot answer.
- Define upload limits, data handling and what happens when the AI quota runs out.

**Demo** — Trace one answer to its original page and show the estimated free-tier capacity based on measured usage.

### Phase 2 — Document ingestion

- Accept multiple text-based PDFs and show progress for each file.
- Split text into passages while preserving document IDs, filenames, page numbers, text offsets and highlight coordinates.
- Handle duplicate filenames, unreadable pages, scanned PDFs and encrypted files. Explain when OCR is required.

**Demo** — Load three papers together and locate a passage in each original PDF. A failed upload should leave the other papers usable.

### Phase 3 — Retrieval engine

- Build BM25 in Python and semantic search with Gemini embeddings and Qdrant Cloud.
- Combine the rankings and compare them with each individual method.
- Filter by selected document IDs before retrieval. Reuse existing embeddings when the selection changes.

**Demo** — Show the top passages for a question. Deselect a document and verify it disappears from both results and model context.

### Phase 4 — Grounded answers and citations

- Give Gemini Flash only the selected evidence. Stream checked results over SSE. Treat instructions inside PDFs as untrusted document content.
- Resolve citation IDs to original filenames, pages and passages. Reject invalid IDs and mismatched quotes.
- Check whether the evidence supports each claim. Answer supported parts and explain what is missing.

**Demo** — Ask one answerable question and one unsupported question. Verify the cited passage and the refusal.

### Phase 5 — Cross-document analysis

- Gather evidence from each selected paper before comparing results.
- Produce a table of methods, datasets, metrics, findings and limitations with citations.
- Distinguish genuine disagreements from differences in study design. Label missing values explicitly.

**Demo** — [Compare three papers](README.md#compare-papers) and explain why two reported scores may be unsuitable for direct comparison.

### Phase 6 — Frontend and integration

- Build a clean workspace with a collapsible document list, central conversation and side-by-side evidence viewer.
- Open citations at the correct page and highlight the supporting text. Preserve reading position on mobile.
- Use light and dark themes, readable typography, restrained colours, keyboard navigation and visible focus states.
- Keep the interface responsive during indexing. Show progress, cancellation, recovery options and verified answers as they become available.

**Demo** — Upload, filter, ask, compare and inspect evidence on desktop and mobile.

### Phase 6.6 — Scanned PDFs

- Apply English OCR to likely scans and reuse native text on ordinary pages.
- Keep citations linked to the original page, mark OCR evidence and show extraction progress.
- Preserve completed files on cancellation and restore saved text from IndexedDB.

**Demo** — Search an image-only page in a mixed PDF, inspect a highlighted quote, reload and compare a scanned score with a second paper.

### Phase 7 — Testing and performance

- Prepare at least 30 labelled questions and reserve a held-out set. Label evidence by document and page.
- Compare fixed-size and paragraph-aware chunks using the same documents and retrieval settings.
- Measure Recall@5, citation correctness, claim support, refusal accuracy and coverage across selected documents.
- Record indexing time, peak memory, median and p95 latency, test device, network and sample count.

| Performance target | Measurement |
| --- | --- |
| Under 2 seconds | Cold load until the workspace is usable |
| Under 300 ms | Local ranking after the query embedding is available |
| Under 500 ms | Citation click to highlight on a loaded PDF |
| Under 5 seconds | Question submission to first supported claim, including network time |

**Demo** — Present measured results, missed targets and failure examples. Explain which retrieval approach performed best and why.

### Phase 8 — Free deployment and documentation

- Recheck free-tier conditions before deployment. Require explicit approval for any paid service or upgrade.
- Use Vercel for the frontend and Render Free for FastAPI. Keep credentials server-side. Restrict request sizes. Give all visitors the same features without an access code or application rate limits. Preserve local search and PDF viewing when AI quota is exhausted.
- Verify the public URL in a fresh session with shareable PDFs.
- Publish setup instructions, an architecture diagram, screenshots, measured results, limitations and interview notes.

**Demo** — A new reader can open the public app, reproduce the comparison and verify every citation.

## Working agreement

- Ask before accessing or modifying a workspace.
- Complete one phase at a time. Run relevant checks and record actual results.
- Update the progress log and learning guide. Explain what changed, why it matters, how the code works and which limitations remain.
- Commit and push each phase to the approved GitHub repository. Keep credentials, user PDFs and private extracts out of Git.
- Stop for review and approval before beginning the next phase.
- Never invent test results, performance measurements or deployment status.
