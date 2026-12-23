# Progress log

## 24 December 2026 · Phase 4 · Ready for review

The [answer demo](../scripts/answers.mjs) passed offline and with the live Cloudflare Workers AI binding through local Wrangler. Both runs used BM25 over the three public papers. Only the approved public questions and retrieved excerpts were used for live testing. No public deployment or billing change was made.

| Final live run | Prompt bytes | Input tokens | Output tokens | Neurons | Round trip |
| --- | ---: | ---: | ---: | ---: | ---: |
| Q05 · BERT corpora | 6,031 | 1,448 | 249 | 33.118 | 1,706 ms |
| Q09 · MMLU ranking | 5,128 | 1,275 | 253 | 30.082 | 1,382 ms |

Q05 returned two citations. The script reopened BERT pages 14 and 5, reconstructed both passage ranges and checked the quotations against the PDF text. Page 5 names BooksCorpus (800M words) and English Wikipedia (2,500M words). Q09 explicitly declined the ranking with zero claims and zero rejected citations.

The table covers the final successful pair only. Earlier Q05 attempts during integration also consumed quota. Wrangler initially rejected an exported model constant. The live binding returned a chat completion envelope, and the model rewrote source text when asked to copy it. The Worker now reads the final message and resolves sentence keys against the supplied evidence. The browser checks the returned quotes again.

All 22 tests passed, including invalid IDs, partial evidence, unrelated quotations, truncated replies, consent and rate limits. The Phase 1 checks, ingestion demo and retrieval comparison passed again. TypeScript and Vite built successfully with a 731.80 kB main bundle warning. The two request timings exclude local retrieval and browser rendering. Browser interaction remains unverified. The request limiter is local to one Worker isolate. Wider evaluation and a shared deployment limit remain future work.

Phase 5 awaits review and approval.

## 24 December 2026 · Phase 3 · Ready for review

Implemented BM25, local MiniLM embeddings, cosine similarity and reciprocal rank fusion. The library can restrict search by file ID and preview the passages that would be available to a later answer step. No answer model or paid API was called.

### Top-five comparison

Ran `npm run retrieval` on the same 202 passages from the three public papers. For each question we counted each labelled document and page once if at least one of the first five passages was on that page. Eight development questions have 11 expected document/page pairs. Q09 and Q10 have no supporting pages and are excluded from this calculation.

| Method | Matched labels | Fraction |
| --- | ---: | ---: |
| BM25 | 9/11 | 81.8% |
| Semantic | 6/11 | 54.5% |
| Hybrid | 8/11 | 72.7% |

BM25 led this small development sample. All modes missed the Transformer hardware page for Q01. BM25 alone found the BERT masking page for Q04. All three found only two of the three Q08 labels. A hit on the right page does not establish that the passage answers the question. Held-out evaluation remains for Phase 7.

- Q05 placed BERT page 5 second in the hybrid list. Excluding BERT removed its passages from all rankings and the preview, including context built from the old list. Removing and restoring the selection required zero new encoder inputs. The full run encoded 202 passages and eight queries.
- All 11 automated tests passed. TypeScript and Vite production builds passed with a main bundle size warning. The compiled worker ran in a simulated web worker environment with the actual local model and WebAssembly. It returned 384-dimensional normalized vectors. The development server served the model, tokenizer and worker. Full browser interaction remains unverified.
- The model is loaded locally using Hugging Face Tokenizers and ONNX Runtime Web directly. First-use CPU cost depends on the device. If model loading fails, the interface offers BM25 and a retry. Generated weights, user documents and extracted passages remain outside Git.

## 24 December 2026 · Phase 2 · Complete

Implemented local multi-file ingestion and a passage viewer with React, TypeScript, Vite and PDF.js 6.4.299. Reader files stay in tab memory. There is no retrieval, AI request or deployment in this phase.

### Three-paper demo

Ran `npm run demo -- --images` with Node 26.15.0 on Windows. The batch included a damaged PDF between the first and second paper. It failed independently. All three valid papers remained readable. Checked the offsets and region bounds for every passage and visually inspected the three rendered highlights.

| Paper | Pages read | UTF-16 units | Passages | Verified page and range |
| --- | ---: | ---: | ---: | --- |
| Transformer | 15/15 | 39,591 | 53 | p. 7 · [2356, 3242) |
| BERT | 16/16 | 64,208 | 85 | p. 5 · [812, 1660) |
| RoBERTa | 13/13 | 48,821 | 64 | p. 4 · [1612, 2457) |
| Total | 44/44 | 152,620 | 202 | Three original pages rendered |

### Other checks

- Six automated tests passed. They cover duplicate names, isolated failures, missing text, budgets, progress, cancellation, original numbering, Unicode boundaries and rotation.
- A password-protected [PDF.js test file](https://github.com/mozilla/pdf.js/blob/master/test/pdfs/issue3371.pdf) produced the unlock instruction. The fixture stays outside Git.
- A simulated DOM run exercised the React controls with three papers, duplicate names, an invalid file and an encrypted file. Fixed duplicate React keys and verified passage switching, removal and clearing. Windows denied the headless Edge launch, so real browser layout and worker behavior still need a browser check.
- TypeScript and the production build passed. Vite flagged the main bundle above 500 kB. The development server served the app and local PDF worker over loopback.

## 24 December 2026 · Phase 1 · Complete

The project repository is [omnagpure/ResearchLens](https://github.com/omnagpure/ResearchLens). The default branch is `main`.

| Check | Observed result |
| --- | --- |
| Source review | Checked the cited sections and table values against the page-indexed text of three versioned public PDFs. Searches for MMLU and H100 returned no matches in any of them. |
| Offline demo on Node.js 26.15.0 | Passed for three papers, eight supported questions, two unsupported questions and eleven page references. Q01 points to page 7, section 5.2. |
| Capacity sample | Eight serialized prompts measured 3,173 bytes in total. Projected capacity was 278 calls at the sample peak or 47 at the proposed input cap. Provider usage remains unmeasured. |
| Git exclusions | Nine sample paths for PDFs, credentials, uploads, extracts and derived data were ignored. |
| Documentation | All ten local links resolved. The ten questions are distinct and two compare papers. |

No PDF binaries, model weights, credentials or private extracts are part of the phase. No app was deployed.
