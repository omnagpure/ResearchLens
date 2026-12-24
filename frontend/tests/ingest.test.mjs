import assert from 'node:assert/strict'
import { test, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { ingest, limits, validateFile, validatePages } from '../src/ingest.ts'
import { forget, savedFiles } from '../src/library.ts'
import { fixture } from './fixture.mjs'

beforeEach(async () => {
  await forget()
  vi.stubGlobal('fetch', vi.fn(async (_, {body}) => {
    if (body.name === 'scan.pdf') return Response.json({detail: 'Needs OCR.'}, {status: 422})
    const text = 'Local test text'
    return Response.json({pages: 1, warnings: [], characters: text.length, readable: [{
      page: 1, text, passages: [{text, page: 1, startOffset: 0, endOffset: text.length,
        regions: [{x: 0, y: 0, width: 1, height: 1}]}]
    }]})
  }))
})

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
  assert.equal((await savedFiles()).length, 2)
  await forget(docs[0].documentId)
  assert.equal((await savedFiles())[0].id, docs[1].documentId)
  await forget()
  assert.equal((await savedFiles()).length, 0)
  assert.notEqual(docs[0].documentId, docs[1].documentId)
  const last = [...events.values()].map(history => history.at(-1))
  assert.match(last[1].error, /OCR/)
  assert.match(last[2].error, /contents/)
  assert.match(last[3].error, /damaged/)
  for (const doc of docs) {
    const history = events.get(doc.documentId)
    assert.deepEqual(history.map(e => e.done), [0, 0, 1])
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

test('cloud deletion can retry after local files are removed', async () => {
  const { markIndexed, dropDocuments, cleanupCloud } = await import('../src/library.ts')
  const ids = [crypto.randomUUID()]
  await markIndexed(ids)
  await dropDocuments(ids)
  fetch.mockResolvedValueOnce(Response.json({}, { status: 502 }))
  await assert.rejects(cleanupCloud)
  fetch.mockResolvedValueOnce(Response.json({ removed: true }))
  await cleanupCloud()
  assert.deepEqual(JSON.parse(fetch.mock.calls.at(-1)[1].body), { documents: ids })
  await cleanupCloud()
  assert.equal(fetch.mock.calls.length, 2)
})

test('stream progress and OCR provenance survive chunk boundaries and storage', async t => {
  const text = 'A survey of 240 volunteers.'
  const result = { pages: 1, warnings: [], characters: text.length, readable: [{
    page: 1, ocr: true, text, passages: [{ page: 1, text, startOffset: 0, endOffset: text.length, regions: [] }]
  }] }
  const lines = JSON.stringify({ page: 1, pages: 1, ocr: true }) + '\n' + JSON.stringify({ result }) + '\n'
  const stream = new ReadableStream({
    start(controller) {
      for (let i = 0; i < lines.length; i += 11)
        controller.enqueue(new TextEncoder().encode(lines.slice(i, i + 11)))
      controller.close()
    },
  })
  fetch.mockResolvedValueOnce(new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson' } }))
  const events = []
  const [doc] = await ingest([fixture('survey.pdf', true)], [], e => events.push(e))
  t.onTestFinished(() => doc.close())
  assert.equal(events[2].ocr, true)
  assert.equal(events[2].total, 1)
  assert.equal(events[2].done, 0)
  assert.equal(doc.readable[0].passages[0].ocr, true)
  assert.equal((await savedFiles())[0].extraction.readable[0].ocr, true)
})

test('interrupted OCR does not save partial text', async () => {
  fetch.mockResolvedValueOnce(new Response('{"page":1,"pages":1,"ocr":true}\n', {
    headers: { 'Content-Type': 'application/x-ndjson' }
  }))
  const events = []
  const docs = await ingest([fixture('partial.pdf', true)], [], e => events.push(e))
  assert.match(events.at(-1).error, /interrupted/)
  assert.equal(docs.length, 0)
  assert.equal((await savedFiles()).length, 0)
})
