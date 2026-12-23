import assert from 'node:assert/strict'
import { test } from 'vitest'
import { ingest, limits, readPages, validateFile, validatePages } from '../src/ingest.ts'
import { splitPage, passageLimit } from '../src/passages.ts'

const source = { documentId: 'abc', filename: 'test.pdf', page: 1 }
const view = { width: 200, height: 100, convertToViewportPoint: (x, y) => [x, 100 - y] }
const content = str => ({
  items: [{ str, dir: 'ltr', transform: [10, 0, 0, 10, 10, 20], width: 120, height: 10, hasEOL: true }],
  styles: {}
})

// Generate small, self-contained text and image-only PDFs in memory.
function fixture(name, image = false) {
  const commands = image
    ? 'q 20 0 0 20 50 30 cm BI /W 1 /H 1 /CS /RGB /BPC 8 /F /AHx ID ff0000> EI Q'
    : 'BT /F1 12 Tf 10 50 Td (Local test text) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + commands.length + ' >>\nstream\n' + commands + '\nendstream'
  ]
  let data = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => {
    const offset = data.length
    data += (i + 1) + ' 0 obj\n' + body + '\nendobj\n'
    return String(offset).padStart(10, '0') + ' 00000 n \n'
  })
  const xref = data.length
  data += 'xref\n0 6\n0000000000 65535 f \n' + offsets.join('')
  data += 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF'
  return new File([data], name, { type: 'application/pdf' })
}

test('duplicate names, a scan and damaged files keep separate identities and progress', async t => {
  const events = new Map()
  const files = [fixture('same.PDF'), fixture('scan.pdf', true), new File(['bad'], 'bad.pdf'),
    new File(['%PDF-1.4\nbroken'], 'corrupt.pdf'), fixture('same.PDF')]
  const docs = await ingest(files, [], event => {
    if (!events.has(event.documentId)) events.set(event.documentId, [])
    events.get(event.documentId).push(event)
  })
  t.onTestFinished(() => Promise.all(docs.map(d => d.close())))
  assert.equal(docs.length, 2)
  assert.equal(events.size, 5)
  assert.notEqual(docs[0].documentId, docs[1].documentId)
  const last = [...events.values()].map(history => history.at(-1))
  assert.match(last[1].error, /OCR/)
  assert.match(last[2].error, /contents/)
  assert.match(last[3].error, /damaged/)
  for (const doc of docs) {
    const history = events.get(doc.documentId)
    assert.deepEqual(history.map(e => e.done), [0, 0, 1, 1])
    assert.equal(history.at(-1).result, doc)
    const [p] = doc.readable[0].passages
    assert.equal(p.text, 'Local test text')
    assert.equal(p.documentId, doc.documentId)
    assert.equal(p.filename, 'same.PDF')
    assert.ok(p.regions.length)
    assert.equal((await doc.pdf.getPage(1)).pageNumber, 1)
  }
})

test('file and tab budgets include exact boundaries', () => {
  const max = { name: 'ok.pdf', size: limits.fileBytes }
  const pair = Array(2).fill({ bytes: limits.fileBytes, pages: 75 })
  validateFile(max, pair)
  validatePages(100, pair)
  assert.throws(() => validateFile({ ...max, name: 'x.txt' }, []), /extension/)
  assert.throws(() => validateFile({ ...max, size: 0 }, []), /empty/)
  assert.throws(() => validateFile({ ...max, size: max.size + 1 }, []), /10 MiB/)
  assert.throws(() => validateFile(max, [...pair, { bytes: 1 }]), /30 MiB/)
  assert.throws(() => validateFile(max, Array(5)), /Five/)
  assert.throws(() => validatePages(101, []), /100 pages/)
  assert.throws(() => validatePages(100, [...pair, { pages: 1 }]), /250 pages/)
})

test('unreadable and empty pages preserve original numbering and report warnings', async () => {
  const pdf = {
    numPages: 3,
    async getPage(page) {
      if (page === 1) throw Error('Unreadable')
      return { getTextContent: () => content(page === 2 ? '' : 'Third page'), getViewport: () => view, cleanup() {} }
    }
  }
  const progress = []
  const signal = new AbortController().signal
  const result = await readPages(pdf, source, 12, n => progress.push(n), signal)
  assert.deepEqual(progress, [1, 2, 3])
  assert.equal(result.readable[0].passages[0].page, 3)
  assert.match(result.warnings[0], /Page 1/)
  assert.match(result.warnings[1], /Page 2.*OCR/)
  assert.equal(result.characters, 12)
  await assert.rejects(readPages(pdf, source, 11, () => {}, signal), /1,000,000/)
})

test('passages round-trip through offsets without splitting a surrogate pair', () => {
  const text = 'x'.repeat(passageLimit - 1) + '😀' + 'y'.repeat(100) + ' Next. '.repeat(260)
  const page = splitPage(source, content(text), view)
  assert.ok(page.passages.length >= 3)
  for (const p of page.passages) {
    assert.ok(p.text.length <= passageLimit && p.text.isWellFormed())
    assert.equal(p.text, page.text.slice(p.startOffset, p.endOffset))
    assert.ok(p.regions[0].width > 0 && p.regions[0].width < 0.6)
  }
  assert.equal(page.passages.map(p => p.text).join('').replaceAll(' ', ''), text.replaceAll(' ', ''))
})

test('rotation transforms highlights into viewport fractions', () => {
  const rotated = { width: 100, height: 200, convertToViewportPoint: (x, y) => [y, x] }
  const [rect] = splitPage(source, content('Example'), rotated).passages[0].regions
  assert.equal(rect.x, 0.18)
  assert.equal(rect.y, 0.05)
  assert.ok(Math.abs(rect.width - 0.1) < 1e-6)
  assert.equal(rect.height, 0.6)
})

test('cancelling pending files leaves completed documents usable', async t => {
  const controller = new AbortController()
  const docs = await ingest([fixture('a.pdf'), fixture('b.pdf')], [], e => {
    if (e.result) controller.abort()
  }, controller.signal)
  t.onTestFinished(() => Promise.all(docs.map(d => d.close())))
  assert.equal(docs.length, 1)
  assert.equal(docs[0].filename, 'a.pdf')
  assert.equal((await docs[0].pdf.getPage(1)).pageNumber, 1)
})
