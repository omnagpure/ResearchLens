# ResearchLens engineering issue log

The [progress log](progress.md) records phase results. This log tracks the problems behind those results, the changes made and the evidence for each claim. The evaluation uses [three public papers and labelled questions](../evaluation/questions.json).

## Phase 5 reliability fixes

The baseline on 24 December 2026 used [commit 8c6eec6](https://github.com/omnagpure/ResearchLens/commit/8c6eec67092f47dc3fe59e7e39e508a946210c50). Follow-up tests used the updated application. Timings are individual observations from local tests against live services. They do not establish typical performance.

### Gemini embedding quota interrupted indexing

- **Observed** — A 19-passage test passed. With 200 passages, the second 64-passage batch returned HTTP 429 after Qdrant stored the first 64 vectors. Cleanup removed all 64.
- **Test workaround** — The test harness waited 62 seconds between full batches. The four batches contained 64, 64, 64 and 8 passages. The initial hybrid request took 145.09 seconds including those waits.
- **Verified** — Subsequent semantic and hybrid queries embedded only their questions. The semantic query with two papers selected took 5.12 seconds. The unsupported hybrid query took 6.37 seconds. Cleanup reduced the test vector count from 200 to zero.
- **Implemented** — A shared, process-local budget counts embedding inputs, including questions and retries. The default allows 80 texts per rolling 62 seconds, with up to 64 per batch. The API checks for saved vectors before sending more text.
- **Live verification** — Time to index 200 passages and return the first hybrid search results for Q08 fell from 145.09 seconds with manual pacing to 135.77 seconds with automatic pacing. The difference was 9.32 seconds (6.4%) across one run per method. Both timings exclude Gemini Flash review. The unpaced run failed before completion.
- **Vector reuse** — The following semantic Q08 and hybrid Q09 searches took 5.01 and 6.05 seconds and embedded only the questions. Cleanup confirmed zero remaining test vectors. A separate in-memory test verified cancellation and resumption after a partial upload.
- **Limit** — The budget cannot account for other clients or daily and token-based limits. The default is a local setting, not a confirmed provider quota.

### Gemini Flash review failed intermittently

- **Observed** — Q08 hit the 45-second read timeout. Q09 returned a provider error inside the event stream despite HTTP 200. The cause of the Q09 error was not established.
- **Manual recovery** — Q08 succeeded on retry in 8.46 seconds. The verifier rejected two proposed values and retained the cited scores. Q09 succeeded on retry in 16.97 seconds with three empty rows and no unsupported MMLU ranking.
- **Implemented** — Answers and comparisons retry transient failures up to twice within 105 seconds. Provider wait hints take precedence over shorter local delays. The browser allows 120 seconds and preserves the local comparison if review fails.
- **Verified recovery** — [Simulated provider tests](../backend/tests/test_gemini.py) covered a timeout followed by success and a timeout followed by HTTP 503 and then success. The comparison stream emitted a single result on recovery.
- **Live limitation** — After a simulated initial timeout on Q08, the first live retry returned 503 and the second timed out. Q09 received three live 503 responses. Both streams ended with an error. The retries ran and stopped as designed. Live Flash recovery remains unverified with the update.

## Engineering changes and evidence

| Problem | Change | Verified result |
| --- | --- | --- |
| Two-column PDF text interleaved when sorted vertically | Preserved the PDF's internal word order in [ingestion](../backend/app/ingestion.py). | Recovered the complete BERT corpus sentence on page 5. Checked passage offsets and highlight regions for 200 passages across 44 pages. |
| Global BM25 ranking missed the page explaining training differences | [Comparison retrieval](../backend/app/comparison.py) selects evidence per paper and then adds study context. | For Q08, ordinary BM25 found 2 of 3 labelled pages. Comparison retrieval found all 3 within five excerpts. The ordinary BM25 result across eight supported questions remained 9 of 11 labelled pages. |
| A missing test score could be filled from another model or experiment | Used [PDF column positions](../backend/app/tables.py) and checked the model, dataset, split, metric and score together. | [Regression tests](../backend/tests/test_comparison.py) cover a blank test column and a score borrowed from another experiment. |
| A score gap could be mistaken for a causal finding | Linked scores and study conditions to their PDF pages. | Q08 verified 83.1 on BERT page 7 and 89.8 on RoBERTa page 9. Different fine-tuning data on RoBERTa page 8 prevents attributing the 6.7-point gap to masking alone. |

## Résumé examples

- Built a Python and React research assistant using BM25, Gemini embeddings and Qdrant. Verified vector reuse and cleanup across 200 passages from three public PDFs.
- Improved evidence coverage on a labelled cross-paper question from two of three supporting pages to all three within a five-excerpt limit, with clickable PDF citations.
- Automated Gemini embedding batches and added bounded retries. In a 200-passage live test, indexing and first hybrid search time fell from 145.09 to 135.77 seconds (6.4%) compared with manual pacing, with no rate-limit errors.
- Validated PDF ingestion, retrieval, retry behavior and cited comparisons with 65 passing local tests across Pytest, Vitest and Playwright.

The 6.7-point F1 gap belongs to the published models and does not measure ResearchLens performance.
