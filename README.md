# ResearchLens

ResearchLens lets you load several PDFs, read the extracted passages and see each passage highlighted on its original page. **Phase 2 is ready for review.** Search and generated answers come later.

## Run the document library

Use Node.js 22.18 or newer. From the project folder, run the following commands and open the local URL printed by Vite.

```sh
npm ci
npm run dev
```

Choose or drop multiple text PDFs. Pick a file, select a page and click a passage to highlight it. All processing runs in the browser. Clear the library, refresh or close the tab to discard the documents. No account or AI key is needed.

The limits are five files, 10 MiB and 100 pages per file, 30 MiB and 250 pages in total, and one million extracted UTF-16 code units. A rejected document leaves other files available. Scans without a text layer require optical character recognition (OCR) before importing. Export a decrypted copy of any password-protected file you are authorized to read.

## Reproduce Phase 2

```sh
npm test
npm run build
npm run papers
npm run demo -- --images
```

The optional `papers` command downloads the three public revisions below from arXiv to the ignored `tmp/papers/` folder. The demo loads them together with a damaged file, checks offsets and coordinates, and renders the three originals. Add `--images` as shown to save local previews in `tmp/previews/`. Once the PDFs are available, the demo works offline.

For the manual check, select the three files in `tmp/papers/` together. Use the page selector and click the passage containing each phrase.

| File | PDF page | Passage to inspect |
| --- | ---: | --- |
| 1706.03762v7.pdf | 7 | Hardware and Schedule, 8 NVIDIA P100 GPUs |
| 1810.04805v2.pdf | 5 | Pre-training data, BooksCorpus (800M words) |
| 1907.11692v1.pdf | 4 | Table 1, dynamic masking row with 78.7, 84.0 and 92.9 |

Read the [learning guide](docs/learning-guide.md) for how the coordinates work and the [progress log](docs/progress.md) for test results and limitations.

## Phase 1 budget and citation demo

Run the following command from the project root with Node.js 20 or newer. No installation, API key or network access is needed to run the checks.

```sh
node scripts/phase1.mjs
```

**What hardware did the original Transformer authors use for training?** They used one machine with eight NVIDIA P100 GPUs. Open [Attention Is All You Need, PDF page 7](https://arxiv.org/pdf/1706.03762v7#page=7) and check the first sentence of §5.2, *Hardware and Schedule*. If your viewer ignores the link fragment, enter 7 in the page control.

> We trained our models on one machine with 8 NVIDIA P100 GPUs.

The demo prints this hand-checked example and estimates the daily AI budget. It runs against fixed public examples. No reader files are opened.

## Review Phase 1

- [Project brief and phase boundaries](ResearchLens.md)
- [Stack, costs, upload limits and data handling](docs/phase-1.md)
- [Ten questions with reference answers and page labels](evaluation/questions.json)
- [Learning guide](docs/learning-guide.md) and [progress log](docs/progress.md)

### Public evaluation papers

Use the linked revisions. Page numbers start at 1 and refer to the PDF viewer.

| ID | Paper | PDF pages | Questions |
| --- | --- | ---: | --- |
| T | [Attention Is All You Need, v7](https://arxiv.org/pdf/1706.03762v7) | 15 | Q01–Q03 |
| B | [BERT, v2](https://arxiv.org/pdf/1810.04805v2) | 16 | Q04–Q05, Q07–Q08 |
| R | [RoBERTa, v1](https://arxiv.org/pdf/1907.11692v1) | 13 | Q06–Q08 |

Q09 and Q10 cover all three papers and require abstention. The examples are public development data. Keep the future held-out test set separate.
