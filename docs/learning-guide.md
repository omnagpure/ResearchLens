# Learning guide

## Follow one answer back to the page

Open [the examples](../evaluation/questions.json) and find Q01. The evidence links document T to PDF page 7 and section 5.2. The document record fixes the arXiv revision. The [demo](../scripts/phase1.mjs) builds the page link from that record and prints the supporting sentence. A reader can check the GPU count and model without trusting an AI response.

Only `quote` contains verbatim text. A `note` paraphrases a source for planning and must never be shown as a direct quotation. The reference answers are for evaluation only.

## Read a comparison carefully

Q08 uses [BERT Table 3](https://arxiv.org/pdf/1810.04805v2#page=7) and [RoBERTa Table 6](https://arxiv.org/pdf/1907.11692v1#page=9). Compare the single-model **test F1** columns for SQuAD 2.0. Subtracting 83.1 from 89.8 gives 6.7 points. [RoBERTa §5.2](https://arxiv.org/pdf/1907.11692v1#page=8) explains a difference in fine-tuning data. The scores support a numerical comparison. They cannot tell us how much masking alone contributed.

Q09 and Q10 have empty evidence arrays. A good answer explains the missing measurement and avoids a fabricated citation. No page label is assigned to an absent result.

## Understand the check

Running `node scripts/phase1.mjs` validates question counts, IDs, page ranges and the distinction between supported and unsupported examples. It measures serialized input sizes using Node's UTF-8 byte counter and applies the [budget formula](phase-1.md). The script runs offline. It cannot judge whether a passage supports a claim, measure provider tokens or test retrieval accuracy. Those checks need the actual system.
