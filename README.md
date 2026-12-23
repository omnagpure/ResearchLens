# ResearchLens

ResearchLens will let readers compare PDFs and check answers against the original pages. **Phase 1 is ready for review.** This workspace contains the plan, evaluation data and an offline citation demo. Uploads, retrieval and AI answers are future work.

## Try the demo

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
