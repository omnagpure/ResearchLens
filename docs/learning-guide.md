# Learning guide

## Phase 4 · From ranked passages to cited sentences

1. [The answer panel](../src/AnswerPanel.tsx) rechecks the selected file IDs and keeps a local map from temporary labels such as `S4` to the PDF, page, offsets and highlight rectangles. Editing the question or changing the search scope clears the panel. Only clicking **Ask Cloudflare AI** submits a request.
2. [The grounding code](../src/grounding.ts) measures the whole serialized model input in UTF-8, including the instructions, sentence keys and JSON schema. The question can use up to 1 KiB. Whole passages are omitted when needed to fit 8 KiB. The preview flags omissions.
3. [The Worker](../worker/index.ts) checks the request and asks the model to select sentence keys. The model sees untrusted text in a separate data message and has no tools. In the BM25 demo, `S4.1` selects the first sentence from the fourth excerpt. The Worker looks up that sentence directly. A generated quotation cannot replace the original wording.
4. The Worker and browser check that each quote matches the cited text after normalizing whitespace. They check boundaries and question terms, flag absent identifiers and filter some instruction-like text. Missing parts must come from the question. The browser resolves each citation to the original passage and highlights that passage on the page.

An explicit refusal, a rejected quotation and a provider failure have different meanings. The first indicates insufficient evidence in the supplied excerpts. The second means a check failed. The third leaves the question unanswered. Local reading and search remain available in each case.

The English relevance checks are heuristics. They can miss synonyms, abbreviations and tables, and a matching word can appear in a sentence about a different experiment. Inspect the original context before drawing conclusions. A refusal about five excerpts does not establish that a fact is absent from the whole library.

## Phase 3 · How a question becomes a ranked list

The [search panel](../src/Search.tsx) keeps the file being read separate from the checkboxes that define search scope. Two files with the same name have different IDs. Switching off a checkbox hides old results immediately. The reader may still show the page you were inspecting.

1. [BM25](../src/retrieval.ts) counts terms in each passage. It gives more weight to rare terms, reduces the gain from repeated words and accounts for passage length. Both term rarity and average length use only selected passages. The constants are k1 = 1.2 and b = 0.75.
2. [MiniLM](../src/embeddings.ts) maps text to 384 numbers using Hugging Face Tokenizers and ONNX Runtime Web. These run directly in a [local worker](../src/encoder.worker.ts). Each window contains up to 254 word pieces plus two special tokens. The encoder pools all unpadded token vectors across windows, then normalizes the result to unit length. The dot product of two such vectors is their cosine similarity.
3. Hybrid search uses reciprocal rank fusion. A passage contributes `1 / (60 + rank)` for each list in which it appears, with ranks starting at one. A high position in both lists tends to help. On the development questions, keyword search found more labelled pages than fusion.
4. The index caches term counts and embeddings by passage object in weak maps. Changing selection keeps the original passage objects. Changing the question reuses the document vectors. Aborted searches cannot publish late rankings. Removing a file releases its references so its entries can be collected.
5. The context preview rechecks selected IDs before taking five passages. Opening the preview sends no request. Filenames and offsets stay in the reader.

Try an unfamiliar question. Semantic search can still return a nearest neighbour even if the paper never addresses the topic. A high rank alone is insufficient evidence for a claim.

## Phase 2 · From a PDF to a highlighted passage

1. [The upload controls](../src/main.tsx) pass browser File objects to [the ingestion queue](../src/ingest.ts). Each file receives a random ID. Two papers named `paper.pdf` remain distinct. The queue reads one file at a time so the remaining page and character budgets stay accurate.
2. PDF.js reads the bytes and returns a document handle. The queue checks file size, header, encryption and page count. Each page yields text items, font metrics and a viewport. A blank, image-only or unreadable page produces a warning. A rejected file releases its document handle. The next upload can still finish.
3. [The passage splitter](../src/passages.ts) concatenates text items in PDF.js order and inserts a newline for each reported line break. Offsets refer to that exact page string. The starting offset is inclusive and the ending offset is exclusive. JavaScript counts UTF-16 code units. `page.text.slice(p.startOffset, p.endOffset)` reconstructs the passage.
4. The splitter stays within one page and aims for a sentence ending in the second half of a 900-character window. It falls back to line breaks, whitespace and finally a safe hard cut. A passage can include multiple paragraphs. This is an initial choice to evaluate later. Embedding token limits need a separate check in Phase 3.
5. Each text run contributes a rectangle. Its baseline and font metrics locate the text, then the PDF.js viewport accounts for cropping, rotation and screen coordinates. Dividing by viewport width and height produces fractions. [The reader](../src/Reader.tsx) uses those fractions over a canvas, keeping the highlights aligned when the page resizes.

### Try tracing one passage

In the public Transformer paper, open PDF page 7 and choose the passage containing “8 NVIDIA P100 GPUs”. The demo found the range `[2356, 3242)`. The highlight covers the whole passage, including nearby optimizer text. The example shows why a passage and an exact supporting quote are different units.

### Limits to keep in mind

PDFs may encode reading order differently from the visual order. Tables, line-end hyphens and multiple columns can produce awkward passages. Splitting inside a text run estimates position by character count, so proportional fonts can shift the edges. A text-free page may be blank or scanned. OCR is required only if the page contains text as an image. This version does not run OCR or send documents to a server.

## Phase 1 · Reference data

### Follow one answer back to the page

Open [the examples](../evaluation/questions.json) and find Q01. The evidence links document T to PDF page 7 and section 5.2. The document record fixes the arXiv revision. The [demo](../scripts/phase1.mjs) builds the page link from that record and prints the supporting sentence. A reader can check the GPU count and model without trusting an AI response.

Only `quote` contains verbatim text. A `note` paraphrases a source for planning and must never be shown as a direct quotation. The reference answers are for evaluation only.

### Read a comparison carefully

Q08 uses [BERT Table 3](https://arxiv.org/pdf/1810.04805v2#page=7) and [RoBERTa Table 6](https://arxiv.org/pdf/1907.11692v1#page=9). Compare the single-model **test F1** columns for SQuAD 2.0. Subtracting 83.1 from 89.8 gives 6.7 points. [RoBERTa §5.2](https://arxiv.org/pdf/1907.11692v1#page=8) explains a difference in fine-tuning data. The scores support a numerical comparison. They cannot tell us how much masking alone contributed.

Q09 and Q10 have empty evidence arrays. A good answer explains the missing measurement and avoids a fabricated citation. No page label is assigned to an absent result.

### Understand the check

Running `node scripts/phase1.mjs` validates question counts, IDs, page ranges and the distinction between supported and unsupported examples. It measures serialized input sizes using Node's UTF-8 byte counter and applies the [budget formula](phase-1.md). The script runs offline. It cannot judge whether a passage supports a claim, measure provider tokens or test retrieval accuracy. Those checks need the actual system.
