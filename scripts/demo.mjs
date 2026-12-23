// Exercise the same ingestion path as the browser with public PDFs only.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ingest } from '../src/ingest.ts'

const { documents } = JSON.parse(await readFile('evaluation/questions.json', 'utf8'))
const checks = [
  [documents.T, 7, '8 NVIDIA P100 GPUs'],
  [documents.B, 5, 'BooksCorpus (800M words)'],
  [documents.R, 4, 'dynamic 78.7 84.0 92.9']
]

const files = await Promise.all(checks.map(async ([{ file }]) =>
  new File([await readFile('tmp/papers/' + file)], file, { type: 'application/pdf' })))
files.splice(1, 0, new File(['%PDF-1.7\ninvalid'], 'damaged.pdf'))
const rows = new Map()
const docs = await ingest(files, [], e => rows.set(e.documentId, e))
try {
  assert.equal(rows.size, 4)
  assert.deepEqual([...rows.values()].filter(e => e.error).map(e => e.filename), ['damaged.pdf'])
  assert.equal(docs.length, 3)
  for (const [index, doc] of docs.entries()) {
    const [expected, number, phrase] = checks[index]
    assert.equal(doc.filename, expected.file)
    assert.equal(doc.pages, expected.pages)
    assert.equal(doc.readable.length, expected.pages)
    const passages = doc.readable.flatMap(p => p.passages)
    for (const p of passages) {
      assert.equal(p.documentId, doc.documentId)
      assert.equal(p.filename, doc.filename)
      assert.equal(p.text, doc.readable[p.page - 1].text.slice(p.startOffset, p.endOffset))
      assert.ok(p.regions.length)
      for (const r of p.regions) {
        assert.ok(r.x >= 0 && r.y >= 0 && r.width > 0 && r.height > 0)
        assert.ok(r.x + r.width <= 1 && r.y + r.height <= 1)
      }
    }
    const hit = passages.find(p => p.page === number && p.text.includes(phrase))
    assert.ok(hit, expected.title)
    console.log(doc.filename, doc.pages, 'pages,', passages.length, 'passages,', doc.characters, 'characters')
    console.log('  page', hit.page, '[' + hit.startOffset + ', ' + hit.endOffset + ')', phrase)
    // A failed neighbor must not prevent rendering the original page.
    const page = await doc.pdf.getPage(number)
    const viewport = page.getViewport({ scale: 1.2 })
    const { canvas, context } = doc.pdf.canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height))
    await page.render({ canvas, viewport }).promise
    context.fillStyle = 'rgba(255,196,0,0.35)'
    for (const r of hit.regions) {
      context.fillRect(r.x * viewport.width, r.y * viewport.height, r.width * viewport.width, r.height * viewport.height)
    }
    if (process.argv.includes('--images')) {
      const { mkdir, writeFile } = await import('node:fs/promises')
      await mkdir('tmp/previews', { recursive: true })
      await writeFile('tmp/previews/' + expected.file + '.png', canvas.toBuffer('image/png'))
    }
  }
  console.log('All three originals rendered after one damaged upload.')
} finally {
  await Promise.all(docs.map(doc => doc.close()))
}
