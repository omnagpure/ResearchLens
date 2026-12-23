// Public questions only. The default runs offline with explicit model fixtures.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ingest } from '../src/ingest.ts'
import { RetrievalIndex } from '../src/retrieval.ts'
import { clean, prepare, verify, bytes, modelInput } from '../src/grounding.ts'
import worker from '../worker/index.ts'

const live = process.argv.includes('--live')
const endpoint = 'http://127.0.0.1:8787/api/answer'
if (live) {
  const status = await fetch(endpoint, { redirect: 'error' }).then(r => r.json())
  assert.ok(status.ready && status.provider === 'Cloudflare Workers AI', 'Start npm run dev:ai first')
}
const { documents, questions } = JSON.parse(await readFile('evaluation/questions.json', 'utf8'))
const files = await Promise.all(Object.values(documents).map(async ({ file }) =>
  new File([await readFile('tmp/papers/' + file)], file)))
const docs = await ingest(files, [], () => {})
try {
  assert.equal(docs.length, 3)
  const rows = docs.flatMap(d => d.readable.flatMap(p => p.passages))
  const scope = new Set(docs.map(d => d.documentId))
  const index = new RetrievalIndex()
  console.log(live ? 'Live Cloudflare demo' : 'Offline demo with fixed model responses. No API calls.')
  for (const id of ['Q05', 'Q09']) {
    const q = questions.find(item => item.id === id)
    const rank = index.keyword(rows, scope, q.question)
    const { input, sources } = prepare(q.question, rank, scope)
    assert.ok(sources.length)
    const request = new Request(endpoint, {
      method: 'POST', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-ResearchLens-Consent': 'yes' },
      body: JSON.stringify(input), signal: AbortSignal.timeout(45000)
    })
    const fixture = { run: async () => {
      if (id === 'Q09') return { response: { claims: [], missing: [q.question] } }
      const { evidence } = sources.find(s => s.passage.page === 5 && s.passage.filename === documents.B.file)
      return { response: { claims: [evidence.id + '.1'], missing: [] } }
    } }
    const start = performance.now()
    const response = live ? await fetch(request) : await worker.fetch(request, { AI: fixture })
    const result = await response.json()
    console.log(id, q.question, bytes(JSON.stringify(modelInput(input))), 'bytes')
    if (live) console.log('Round trip', Math.round(performance.now() - start), 'ms')
    if (live && result.usage) console.log('Provider usage', result.usage)
    assert.equal(response.status, 200, result.error)
    const answer = verify(result, input)
    console.log('Accepted', answer.claims.length, 'withheld', result.rejected, 'missing', answer.missing)
    for (const claim of answer.claims) {
      const { passage } = sources.find(s => s.evidence.id === claim.id)
      const doc = docs.find(d => d.documentId === passage.documentId)
      const original = await doc.pdf.getPage(passage.page)
      const page = (await original.getTextContent()).items.map(item =>
        'str' in item ? item.str + (item.hasEOL ? '\n' : '') : '').join('')
      assert.ok(clean(page.slice(passage.startOffset, passage.endOffset)).includes(claim.quote))
      console.log('Verified', claim.id, passage.filename, 'p.', passage.page)
    }
    if (id === 'Q05') {
      assert.ok(answer.claims.some(c => {
        const p = sources.find(s => s.evidence.id === c.id).passage
        return p.filename === documents.B.file && p.page === 5 && /BooksCorpus/.test(c.quote)
      }), 'Missing the reference passage on BERT page 5')
      assert.match(answer.claims.map(c => c.quote).join(' '), /800M.*2,500M/)
    } else {
      assert.equal(answer.claims.length, 0)
      assert.equal(result.rejected, 0, 'Rejected output is not an explicit refusal')
      assert.ok(answer.missing.some(part => part.includes('MMLU')))
      console.log('Refused unsupported MMLU ranking with no citations.')
    }
  }
} finally {
  await Promise.all(docs.map(d => d.close()))
}
