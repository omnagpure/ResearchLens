# ResearchLens learning guide

## Phase 1 · Boundaries

Start with [the API](../backend/app/main.py) and [the reader](../frontend/src/main.tsx). Vite proxies browser requests to FastAPI during development. The health endpoint reports configuration flags without returning credentials. Python owns the retrieval and answer logic. The browser owns the files, selection and original page view. See the [architecture](phase-1.md) for the intended data flow.

## Phase 2 · Following a passage

[PyMuPDF](../backend/app/ingestion.py) reads words in the PDF's internal order. The extractor inserts spaces and groups words into passages of up to 900 Unicode code points on one page. Offsets refer to this normalized Python string. A code point can occupy two JavaScript UTF-16 units, so the reader uses the returned text and geometry directly. Each line rectangle is rotated into the displayed orientation and divided by page dimensions.

[IndexedDB](../frontend/src/library.ts) saves each File with its extraction and random ID. Restoring the library reads those records locally and opens each original in PDF.js. PDFs with identical names remain separate. Textless pages need OCR and reading order depends on how the PDF was authored.

## Phase 3 · Ranking

[Search](../frontend/src/Search.tsx) sends only selected passages to [FastAPI](../backend/app/retrieval.py). FastAPI filters IDs again. BM25 computes term frequencies, document frequencies and average passage length over the selection. An exact keyword in a short passage can outrank a related phrase.

The [Gemini adapter](../backend/app/gemini.py) requests 768-dimensional vectors with distinct query and document prefixes. A point ID depends on a random document ID, page, offset and text. Qdrant reuses existing vectors, limits cosine search to the current point IDs and returns no stored document text. RRF adds `1 / (60 + rank)` across the two top-50 lists and takes five results. The browser looks up the originals using document ID, page and offset.

The local API uses one process to serialize vector updates and deletions. Production deployment will need access controls, shared request limits and a cleanup policy for abandoned sessions.

## Phase 4 · Verified answers

[The answer endpoint](../backend/app/answers.py) accepts a question of up to 1 KiB and checks that every submitted passage belongs to the selection. It constructs an 8 KiB prompt by adding whole excerpts. The model sees temporary sentence IDs, page numbers and text. It has no tools. The browser keeps the filename and highlight coordinates.

The model selects sentence IDs and identifies missing parts using phrases from the question. FastAPI looks up the original wording, checks boundaries, rejects invalid keys and filters unrelated or instruction-like text. The English relevance rules are conservative heuristics. Shared terms alone cannot prove a conclusion. Tables, fragmented lines and abbreviations can cause false rejections.

[The stream reader](../frontend/src/stream.ts) handles UTF-8 characters split between chunks. The server starts the stream with an omission count, waits for the structured selection, then emits an event for each accepted quotation and a final summary. The browser checks each quote against the corresponding passage before showing it. A rejected selection, an unsupported question and a provider error produce different messages. Quota failures leave BM25 and the reader available.

## Phase 5 · Comparing papers

A single ranked list can leave one paper out. For [Q08](../evaluation/questions.json), the ordinary BM25 top five include both score tables but miss the page explaining the training data. The [comparison endpoint](../backend/app/comparison.py) ranks passages within each selected paper. It reserves one excerpt per paper with a candidate, then adds context about study design, up to two excerpts per paper and five overall. [Semantic retrieval](../backend/app/retrieval.py) reuses one query vector across separate document filters.

[Table extraction](../backend/app/tables.py) uses horizontal word positions to associate numbers with repeated metric headings. A blank test column must stay blank even if a development score appears beside it. The parser recognizes a limited set of grouped headers, versioned datasets and split labels within a single passage. Scans, unusual layouts and tables that cross passage boundaries can leave gaps.

`POST /api/compare/evidence` returns passage locations, one record per selected paper and notes for pairs with evidence. The API looks for labelled fields, simple result sentences and unambiguous table entries. Each score needs a method, dataset, split and metric from the same source. Different datasets, splits, metrics or percent units block numeric ranking. Matching those fields allows a descriptive gap. Different training conditions still prevent a causal conclusion. The disagreement check looks for an explicit negation under matching reported conditions and method. Paraphrases can escape this check.

`POST /api/compare` is an optional review. It uses temporary source labels, whole excerpts and the same 8 KiB prompt budget and local request limit as answers. The server checks suggested values against the cited text and keeps existing local values. [The browser](../frontend/src/comparison.ts) verifies document identity, quotations and pair references before [displaying each paper as a column](../frontend/src/ComparisonPanel.tsx). Exact wording alone cannot prove that the paper endorses a result. Open the cited page to check for baselines, footnotes and other qualifications.

### Handling timeouts and quota limits

The [Gemini adapter](../backend/app/gemini.py) limits each call to three attempts. After a timeout, network failure or eligible HTTP error, it waits one second before the first retry and two before the second. A longer wait from `Retry-After` or Gemini's `retryDelay` takes precedence. If the requested wait exceeds 15 seconds for generation or 90 for embeddings, the API returns an error. An explicit daily or zero-quota violation ends the call immediately. With no wait hint, an embedding 429 waits a full window and a generation 429 returns immediately.

Each provider attempt has a 45-second timeout. Generation shares a 105-second deadline across all attempts, leaving 15 seconds before the browser's timeout. The stream emits one final result or error. Check that event even when the HTTP status is 200.

The embedding budget stores a timestamp per attempted text. Before sending a batch it waits for enough old timestamps to expire. A two-second margin around the one-minute window accounts for network timing. This local policy cannot track other processes, token limits or daily usage. [Retrieval](../backend/app/retrieval.py) looks up existing vectors before embedding, saves each completed batch and stops pending work when the browser disconnects. [Regression tests](../backend/tests/test_gemini.py) use a simulated clock to check timing and resume behavior without contacting providers.

## Phase 6 · Workspace and evidence

[App](../frontend/src/main.tsx) separates which document is open from which documents are included. Opening a citation changes the viewer without triggering a search. Changing the included documents changes the React key of [Search](../frontend/src/Search.tsx). React then unmounts the old conversation, aborts its requests and starts with an empty history for the new selection.

Each completed search stores its own question, search method and resolved passages or comparison. Stable turn IDs keep streamed claims and reviews attached to the right question when an older turn collapses. The last ten turns live in memory. Questions are independent and only the current evidence is sent for review.

The mobile layout hides inactive panels with CSS so the page, zoom, scroll position and draft survive tab switches. [Reader](../frontend/src/Reader.tsx) uses normalized regions to keep highlights aligned at different widths. Clicking a citation creates a fresh target even if the passage is already selected. The viewer scrolls to the first highlight after PDF.js renders the page. Switching back through the Evidence tab leaves manual scrolling intact.

The embedding endpoint returns its matches in one response. The browser displays the stage and elapsed time during the wait. Cancellation aborts the request, keeps the question and permits a retry. Only the current controller can clear the pending state, so a late cancellation cannot overwrite a newer request. Answer claims still arrive through the existing SSE verifier.

Try this with the public papers. Exclude the Transformer, search for “How many words in BooksCorpus and English Wikipedia?” and inspect BERT page 5. Compare SQuAD 2.0 test F1 for BERT-Large and RoBERTa. Open the 89.8 citation on page 9, zoom in, switch to Chat and return to Evidence. The [browser tests](../frontend/e2e/reader.spec.mjs) exercise these steps with a simulated Gemini response.

## Phase 6.5 · Interface refinements

[Welcome](../frontend/src/Welcome.tsx) uses a native dialog for the three quick guides. The illustrations are SVG and the app serves DM Sans locally. Theme variables cover the upload screen, results and reader. The stylesheet limits motion to readers who have not requested reduced motion.

[Reader](../frontend/src/Reader.tsx) reuses the open PDF.js document to draw a small first-page thumbnail. Expanding the desktop reader changes the layout and keeps the conversation mounted. Hiding highlights only affects their opacity. Their positions still guide scrolling, and a new citation restores the overlay.

[Search](../frontend/src/Search.tsx) starts a result preview near a matching word when possible. It marks literal question terms in the visible text. These marks help readers scan results. The original passage still goes to the reader and the existing verification steps still apply to every generated citation.

## Phase 6.6 · Selective OCR

[Ingestion](../backend/app/ingestion.py) starts with native PDF words. On pages with no words, an image covering at least 1% of the page triggers OCR. A page with 1–11 native words needs an image covering at least half the page. This catches scans with an added page number or short footer. With 12 or more native words, extraction uses those words directly. These thresholds are heuristics.

The API flattens display rotation on the temporary copy before [PyMuPDF OCR](https://pymupdf.readthedocs.io/en/latest/ocr/index.html). Rendering targets 200 dpi and caps the longest side at 2,600 pixels. Full OCR reads an image-only page. Partial OCR preserves native text while recognizing the remaining content. The resulting words use the same passage offsets and normalized line regions as native words. The browser labels evidence at page granularity. Verifying a quote against OCR output cannot establish that the engine read every character correctly.

The browser requests newline-delimited JSON from `POST /api/extract`. The server sends the page number, total and OCR flag before processing each page. It returns the complete extraction or an error in the last record. Existing JSON clients still receive the original single response. One worker owns PDF operations. A disconnect stops further pages and schedules cleanup behind any running OCR call.

[The upload client](../frontend/src/ingest.ts) stores the finished extraction in IndexedDB. OCR flags travel with passages in the browser. Answer, comparison and vector requests retain their existing field selections. The [synthetic scan fixture](../backend/tests/scan_fixture.py) rasterizes printed English text before testing recognition. No source PDFs are checked in.

## Phase 7 · Measuring retrieval and answers

[Passage construction](../backend/app/ingestion.py) keeps each passage on one page and caps it at 900 characters. Fixed windows stop at the last word that fits. Sentence windows prefer the last sentence ending after 450 characters. Paragraph windows prefer a change of PDF text block after 450 characters, then fall back to a sentence or word boundary. PDF blocks approximate paragraphs. A table row or caption can also form a block. The app uses sentence windows.

[The benchmark](../backend/app/benchmark.py) counts distinct required document-page pairs in the first five passages. Five hits on one page earn one match. On a question requiring two papers, a hit in one paper covers only half the required documents even when it includes several relevant passages. The comparison route also selects useful rows and study conditions, so its balanced selection is reported separately.

An exact quote can come from an alternative valid page, and a correct page can still contain a quote that does not answer the question. [The audit](../backend/app/answer_audit.py) checks quotation identity separately from reference-page agreement and per-claim review. Compare the answerable-question success rate with the unsupported-question refusal rate. Refusing everything would score perfectly on the latter.

The upload screen now imports PDF.js when a document is opened. The [browser benchmark](../frontend/bench/performance.spec.mjs) separately measures the empty screen and reopening saved files so the deferred cost remains visible. See the [results](phase-7.md) and [reproduction steps](../evaluation/README.md).
