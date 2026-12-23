# Learning guide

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
