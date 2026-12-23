import test from 'node:test'
import assert from 'node:assert/strict'
import { RetrievalIndex, buildContext, fuse } from '../src/retrieval.ts'

const passage = (documentId, text, page = 1) => ({
  documentId, filename: 'same.pdf', text, page, startOffset: 0, endOffset: text.length, regions: []
})
const all = new Set(['a', 'b'])
const onlyA = new Set(['a'])
const rows = [passage('a', 'Deep learning'), passage('a', 'Training hardware', 2), passage('b', 'GPU chip')]

test('BM25 uses only selected corpus statistics and ranks by term frequency', () => {
  const index = new RetrievalIndex()
  const a = [passage('a', 'GPU chip'), passage('a', 'gpu GPU', 2)]
  const matches = index.keyword(a, onlyA, 'GPU')
  assert.equal(matches[0].passage.page, 2)
  assert.deepEqual(index.keyword([...a, rows[2]], onlyA, 'gpu'), matches)
  assert.deepEqual(index.keyword(rows, onlyA, 'GPU'), [])
  assert.deepEqual(index.keyword(rows, new Set(), 'learning'), [])
  assert.equal(index.keyword([passage('a', 'Train-\ning')], onlyA, 'training').length, 1)
})

test('fusion uses ranks, merges shared passages and preserves duplicate filenames', () => {
  const a = { passage: rows[0], score: 1 }
  const b = { passage: rows[1], score: 1e6 }
  const c = { passage: rows[2], score: 0.01 }
  const hits = fuse([b, a], [a, c])
  assert.equal(hits.length, 3)
  assert.equal(hits[0].passage, a.passage)
  assert.equal(hits[0].score, 1/61 + 1/62)
})

test('semantic matches need no shared terms and selection changes reuse vectors', async () => {
  const index = new RetrievalIndex()
  const inputs = []
  const embed = async texts => {
    inputs.push(...texts)
    return texts.map(t => Float32Array.from(t === 'Deep learning' ? [0, 1] : [1, 0]))
  }
  const run = ids => index.search(rows, ids, 'processor', embed)
  const initial = await run(onlyA)
  assert.deepEqual(initial.keyword, [])
  assert.equal(initial.semantic[0].passage, rows[1])
  assert.ok(!inputs.includes('GPU chip'))
  const wide = await run(all)
  assert.equal(inputs.length, 4)
  const narrow = await run(onlyA)
  for (const list of Object.values(narrow)) assert.ok(list.every(h => h.passage.documentId === 'a'))
  assert.deepEqual(buildContext(wide.hybrid, onlyA), buildContext(narrow.hybrid, onlyA))
  await run(all)
  assert.equal(inputs.length, 4)
})

test('context rechecks scope before applying the five-passage cap and omits filenames', () => {
  const hits = Array.from({ length: 8 }, (_, i) => ({ passage: passage(i < 2 ? 'b' : 'a', 'x', i + 1), score: 1 }))
  const result = buildContext(hits, onlyA)
  assert.deepEqual(result.map(c => c.page), [3, 4, 5, 6, 7])
  assert.ok(result.every(c => c.documentId === 'a' && !('filename' in c)))
  assert.deepEqual(buildContext(hits, new Set()), [])
})

test('empty scope or query skips encoding and cancelled results cannot be published', async () => {
  const index = new RetrievalIndex()
  const never = () => assert.fail('Unexpected embedding call')
  for (const [ids, q] of [[new Set(), 'gpu'], [all, '  ']]) {
    assert.deepEqual((await index.search(rows, ids, q, never)).hybrid, [])
  }
  const controller = new AbortController()
  const stop = async texts => { controller.abort(); return texts.map(() => new Float32Array([1])) }
  await assert.rejects(index.search(rows, all, 'gpu', stop, undefined, controller.signal), {name:'AbortError'})
  assert.equal(index.keyword(rows, all, 'gpu')[0].passage, rows[2])
})
