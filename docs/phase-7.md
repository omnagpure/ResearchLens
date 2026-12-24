# Phase 7 evaluation

**Keep sentence boundaries.** On the held-out questions, hybrid and semantic search each recovered 9 of 11 required pages. Keyword search recovered 8. Changing the chunk boundaries produced no improvement on this split. Keyword search remains the default because it works locally without sending passages for embedding. Hybrid is the strongest candidate when a reader opts in to cloud search.

**Answer coverage is the main gap.** Of 27 answerable questions, 17 received at least one supported claim. The app declined all seven unsupported questions. It exceeded the five-second p95 answer target. These measurements describe a local production build using three public research papers and should not be extrapolated to other document types or a hosted service.

## Latency

| Operation | Samples | Median | p95 | Target | p95 result |
|---|---:|---:|---:|---:|---|
| Fresh upload screen | 20 | 151 ms | 168 ms | <2 s | Pass |
| Reopen all three PDFs with HTTP cache disabled | 20 | 864 ms | 895 ms | <2 s | Pass |
| Local hybrid ranking after embedding, held out | 12 | 38 ms | 46 ms | <300 ms | Pass |
| Citation click to visible highlight | 20 | 106 ms | 463 ms | <500 ms | Pass |
| Submit to first claim when the first quote was supported | 16 | 3.44 s | 6.75 s | <5 s | Miss |

The p95 uses the nearest rank. For fewer than 20 samples this is the maximum. **One citation took 529 ms.** The test alternated between the original BERT and RoBERTa score tables in already open documents and waited for the page, highlight and two animation frames. Each jump also checked the selected passage for the correct score. The cold timings start at navigation and exclude launching Edge. Loading PDF.js only on opening a document reduced the initial JavaScript file from 794.01 to 309.26 kB before compression. The deferred PDF.js module is 486.26 kB.

The browser submitted each question, waited for the local keyword results, clicked Ask Gemini Flash and timed the first visible quote, refusal or warning. This includes browser automation, transport, model retries and local verification. Across all 34 outcomes the median was 3.20 s and p95 was 6.75 s. Q01 ended in a refusal after 49.44 s. Only **13 of 27** answerable questions had a confirmed supported first quote under five seconds. Three supported first quotes were slower. Q26 had a useful second quotation whose separate arrival time was not measured. Ten questions received no supported answer.

## Retrieval

The [34 questions](../evaluation/questions.json) split into 22 development and 12 held-out questions on the same 44 pages. The split tests new questions about known documents. Unsupported questions count toward refusal and timing measurements and have no required pages. Recall@5 is the fraction of labelled document-page pairs found in five passages, counting a given page once per question. The document coverage columns count required papers with at least one matching labelled page on multi-paper questions only.

| Boundaries | Passages | Method | Dev pages | Held-out pages | Dev documents | Held-out documents |
|---|---:|---|---:|---:|---:|---:|
| Fixed | 193 | BM25 | 19/22 | 8/11 | 5/6 | 1/4 |
| Fixed | 193 | Semantic | 19/22 | 9/11 | 4/6 | 2/4 |
| Fixed | 193 | Hybrid | 20/22 | 9/11 | 5/6 | 2/4 |
| Sentence | 200 | BM25 | 19/22 | 8/11 | 5/6 | 1/4 |
| Sentence | 200 | Semantic | 19/22 | 9/11 | 4/6 | 2/4 |
| Sentence | 200 | Hybrid | 20/22 | 9/11 | 5/6 | 2/4 |
| Paragraph | 216 | BM25 | 19/22 | 8/11 | 5/6 | 1/4 |
| Paragraph | 216 | Semantic | 20/22 | 9/11 | 4/6 | 2/4 |
| Paragraph | 216 | Hybrid | 20/22 | 9/11 | 5/6 | 2/4 |

All variants used the same PDF word order, page boundaries, 900-character limit, questions and three selected documents. Paragraph boundaries use PDF text blocks as a proxy. The semantic ranker uses 768-dimensional Gemini Embedding 2 vectors and local Qdrant cosine similarity. Hybrid combines up to 50 hits from each list with reciprocal rank fusion and a constant of 60. The comparison-specific selector is also recorded in [the retrieval data](../evaluation/retrieval.jsonl). It favours tables and experiment conditions and is evaluated separately from general search.

Hybrid tied for the best development recall using every boundary method. With sentence boundaries it recovered the Transformer hardware page missed by BM25 on Q01 and the BERT score page missed by vector search on Q08. On held-out Q30, both vector-based methods found the RoBERTa hardware page but missed BERT page 13. All methods missed BERT page 4 on Q29, where RoBERTa page 6 restates both vocabulary sizes. Strict page recall can therefore undercount useful evidence. The held-out difference is one page on a small sample.

## Live answers and citations

The live browser run used the current sentence splitter, BM25 and all three documents. These results measure the default answer path independently of the retrieval experiment. All 34 recorded outcomes indicated the Gemini 3.5 Flash-Lite fallback after a primary quota limit. The run resumed after Q07. A preliminary Q01 request had to be repeated because Edge did not retain its event stream. The browser now records displayed text. The 34 rows contain one completed observation per question.

| Check | Development | Held out | Total |
|---|---:|---:|---:|
| Correct PDF, page and exact extracted quote | 11/11 | 9/9 | 20/20 |
| Citation on a pre-labelled page | 9/11 | 9/9 | 18/20 |
| Quote directly supports a requested fact | 11/11 | 8/9 | 19/20 |
| Answerable questions with at least one supported claim | 10/18 | 7/9 | 17/27 |
| Explicit refusals on unsupported questions | 4/4 | 3/3 | 7/7 |

Per-claim review used the question, reference answer and cited passage. It was a single review without an independent second grader. Partial evidence counts toward coverage. It does not establish a complete answer. Six answerable questions drew explicit refusals and four had all proposed material withheld by verification.

- **Q04 and Q05** supplied valid evidence from alternative pages. Their exact citations passed the text check but missed the original page labels.
- **Q08** supplied only BERT's test score. The dedicated comparison route recovered both scores and the differing training conditions. Prefer that route for multi-paper numeric questions.
- **Q26** first described relative-position reasoning. The second quote directly explained the choice over learned embeddings through possible extrapolation to longer sequences. Only that second quote passed the strict review.
- **Q27** had its reference page in the BM25 results but no quote survived verification. Inspect sentence splitting and rejection reasons before relaxing any verification rule.

## Indexing and environment

Each row below is a fresh development process. Timings are median / p95 across five full extractions and five local index builds. Peak working set covers the Python benchmark process including libraries, extraction, vectors and local Qdrant. It excludes the browser. Index timing starts with vectors in memory and includes collection creation, point construction and upsert.

| Boundaries | Extract 3 PDFs | Build local index | Peak working set |
|---|---:|---:|---:|
| Fixed | 487 / 828 ms | 36 / 43 ms | 131.7 MiB |
| Sentence | 527 / 1,263 ms | 38 / 41 ms | 131.7 MiB |
| Paragraph | 533 / 1,310 ms | 47 / 48 ms | 132.0 MiB |

The first 200 sentence passages took 134.37 s across four live embedding batches including pacing and cache writes. Across all strategies the cache contained 574 distinct passage vectors and 34 query vectors. Identical texts were reused. Batch waits and reuse make the other live indexing durations unsuitable for comparing splitters. Local ranking excludes vector generation, network and index construction.

Windows, Intel Core i5-13500HX, 15.7 GiB usable RAM, Python 3.13.2, Node 26.15.0 and headless Edge 159.0.4402.78. Vite preview and FastAPI communicated over loopback. Gemini used the machine's existing internet connection without artificial throttling. Bandwidth and link type were not measured. Live embedding and answer collection overlapped. No hosted Qdrant collection was used.

[Reproduce the benchmark](../evaluation/README.md) · [Browser timings](../evaluation/browser.json) · [Per-question audit](../evaluation/answers.jsonl) · [Retrieval results and misses](../evaluation/retrieval.jsonl)
