import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ingest } from '../src/ingest.ts'
import { createEncoder } from '../src/embeddings.ts'
import { RetrievalIndex, buildContext } from '../src/retrieval.ts'

const { documents, questions } = JSON.parse(await readFile('evaluation/questions.json', 'utf8'))
const files = await Promise.all(Object.values(documents).map(async ({ file }) =>
  new File([await readFile('tmp/papers/' + file)], file)))
const docs = await ingest(files, [], () => {})
try {
  assert.equal(docs.length, 3)
  const passages = docs.flatMap(d => d.readable.flatMap(p => p.passages))
  const scope = new Set(docs.map(d => d.documentId))
  const index = new RetrievalIndex()
  const model = await createEncoder(await readFile('public/minilm/model.onnx'),
    await readFile('public/minilm/tokenizer.json', 'utf8'), await readFile('public/minilm/tokenizer_config.json', 'utf8'))
  let inputs = 0
  const encode = batch => { inputs += batch.length; return model(batch) }
  const totals = { keyword: 0, semantic: 0, hybrid: 0 }
  let labels = 0
  for (const q of questions.filter(q => q.evidence.length)) {
    const ranks = await index.search(passages, scope, q.question, encode)
    labels += q.evidence.length
    const hits = {}
    for (const [method, list] of Object.entries(ranks)) {
      const top = list.slice(0, 5)
      hits[method] = q.evidence.filter(e => top.some(({ passage: p }) =>
        p.filename === documents[e.doc].file && p.page === e.page)).length
      totals[method] += hits[method]
    }
    console.log(q.id, hits, 'of', q.evidence.length)
    if (q.id === 'Q05') {
      console.log(q.question)
      const top = ranks.hybrid.slice(0, 5)
      for (const { passage: p } of top) console.log(p.filename, 'p.', p.page, p.text.slice(0, 70).replaceAll('\n', ' '))
      const excluded = top[0].passage.documentId
      const subset = new Set(scope)
      subset.delete(excluded)
      const before = inputs
      const narrowed = await index.search(passages, subset, q.question, encode)
      for (const rank of Object.values(narrowed)) assert.ok(rank.every(h => h.passage.documentId !== excluded))
      for (const rank of [top, narrowed.hybrid]) {
        assert.ok(buildContext(rank, subset).every(c => c.documentId !== excluded))
      }
      assert.equal(buildContext(narrowed.hybrid, subset).length, 5)
      await index.search(passages, scope, q.question, encode)
      assert.equal(inputs, before)
      console.log('Removal and reselection passed with no new embedding calls.')
    }
  }
  console.log('Labelled document/page matches in top 5:', totals, 'out of', labels)
  console.log(passages.length, 'passages,', inputs, 'total encoder inputs')
} finally {
  await Promise.all(docs.map(d => d.close()))
}
