# Phase 1 decisions

## What runs where

| Component | Choice | Reason |
| --- | --- | --- |
| Interface | React, TypeScript and Vite on Cloudflare Workers Static Assets | A static build keeps reading available when AI requests fail. Only the answer route needs server code. |
| PDF reading | PDF.js in the browser | The text layer and viewport share page coordinates for future highlights. |
| Search | Local BM25 plus cosine similarity, combined with reciprocal rank fusion | Keywords capture exact terms. Embeddings help with paraphrases. Rank fusion avoids comparing unrelated raw scores. |
| Embeddings | Transformers.js with ONNX MiniLM in a browser worker | Document and query vectors use the reader's device, consuming zero hosted inference calls. |
| Generation | A Cloudflare Worker calling Workers AI through its AI binding | One stateless call per submitted question, with no client API key or hosted vector database. |

Use [Transformers.js feature extraction](https://huggingface.co/docs/transformers.js/api/pipelines#module_pipelines.FeatureExtractionPipeline) with `onnx-community/all-MiniLM-L6-v2-ONNX`, mean pooling and normalization. [MiniLM](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) produces 384 values per vector. Keep each input within 256 word pieces including special tokens. Start with English text. Load pinned model assets on demand, split any self-hosted file larger than 25 MiB and cache only public assets. If download or execution fails, keep keyword search and the reader available.

## Free-tier budget

Provider documentation checked on 24 December 2026. Use Workers Free only. No deployment, billing changes or paid fallback are authorized.

- [Static asset requests](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) are free and unlimited when served directly. Avoid running the Worker before static routes.
- [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) allows 100,000 dynamic requests per day and 10 ms of CPU per request. Keep parsing and ranking in the browser. Test the proxy's CPU use before deployment.
- [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) lists 10,000 neurons per day, resetting at 00:00 UTC (05:30 IST). For [gpt-oss-20b](https://developers.cloudflare.com/workers-ai/models/gpt-oss-20b/), budget 18,182 neurons per million input tokens and 27,273 per million output tokens. Check [model rate limits](https://developers.cloudflare.com/workers-ai/platform/limits/) again before deployment.

### How many answers might fit?

The [offline demo](../scripts/phase1.mjs) measured eight serialized prompts with short evidence notes or a quote. They totalled **3,173 UTF-8 bytes**, averaging 396.625 and peaking at 554. The sample omits reference answers and the two unsupported cases. Actual retrieved passages will usually be longer.

| Scenario | Input budget | Output budget | Estimated neurons per call | Calls per day |
| --- | ---: | ---: | ---: | ---: |
| Largest measured example | 810 tokens | 512 tokens | 28.691 | 278 |
| Proposed 8 KiB prompt limit | 8,448 tokens | 512 tokens | 167.565 | 47 |

Allow one input token per measured byte plus 256 tokens for message formatting. Allow the full output budget including reasoning. These are conservative planning assumptions. No provider token counts or inference charges were measured.

```text
neurons = (input_tokens × 18182 + output_tokens × 27273) / 1000000
calls_per_day = min(100000, floor(8000 / neurons))
```

The 20% reserve leaves headroom for failed requests and other usage. **Plan for 47 full-size calls per day across the account** assuming no other workload uses the remaining budget. This is an estimate of calls, not successful answers. Replace estimates with provider usage from public samples when integration is available. Recheck pricing, model availability, CPU time and per-minute limits before release.

## Reader limits and privacy

These are proposed application limits. Enforcement belongs to the implementation phases.

- Accept up to five text PDFs per tab, 10 MiB and 100 pages each, with totals of 30 MiB and 250 pages. Cap extracted text at 1 million characters per tab. Reject only the file that crosses a limit. Validate PDF content as well as the extension.
- Give each file a distinct ID even when names match. Skip unreadable pages with a warning, flag scans for OCR and reject encrypted files with an unlock instruction. Keep readable documents available.
- Keep PDFs, filenames, extracted text, vectors and chat in tab memory. Clear associated data and revoke object URLs on removal or reset. Closing or refreshing the tab discards the session. Do not log bodies or save reader data to persistent browser storage.
- Start in local search mode. Before the first cloud answer, disclose the provider and obtain opt-in. Send the question and at most five selected excerpts with opaque IDs and page numbers. Exclude raw files, filenames, unselected material and prior chat. Enforce a 1 KiB question and 8 KiB total serialized prompt including instructions. Trim whole excerpts if needed and disclose missing coverage.
- Treat excerpts as untrusted evidence. Disable tools, persistent sessions, prompt logging and response caching. Use standard stateless inference and review [Cloudflare's data handling and exceptions](https://developers.cloudflare.com/workers-ai/platform/data-usage/) before release. An excerpt can itself contain sensitive information. Users who decline cloud processing retain local search.

## Exhaustion and recovery

Allow one in-flight request per tab. Set a server-side rate limit of five answer requests per minute per client. On a temporary rate limit, show the retry time if supplied. On confirmed daily exhaustion, disable generation until the UTC reset and show the reset time. On ambiguous failures, offer manual retry without promising a reset time. Never automatically retry, switch providers or start billing. In every case keep local ranking, page links and PDF viewing available. Label retrieved excerpts as search results.
