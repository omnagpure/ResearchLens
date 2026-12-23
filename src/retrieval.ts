import type { Passage } from './passages.ts'

export type Method = 'keyword' | 'semantic' | 'hybrid'
export type Hit = { passage: Passage; score: number }
export type Encoder = (texts: string[]) => Promise<Float32Array[]>
const stop = new Set('a an and are as at be by did do does for from how in is it of on or that the to was were what which with'.split(' '))

function terms(text: string) {
  const normalized = text.toLowerCase().replace(/(\p{L})-\s*\n\s*(?=\p{L})/gu, '$1')
  return (normalized.match(/[\p{L}\p{N}]+(?:\.\d+)?/gu) ?? []).filter(t => !stop.has(t))
}

function prepare(passage: Passage) {
  const words = terms(passage.text)
  const tf = new Map<string, number>()
  for (const word of words) tf.set(word, (tf.get(word) ?? 0) + 1)
  return { passage, length: words.length, tf }
}

type Row = ReturnType<typeof prepare>
const descending = (a: Hit, b: Hit) => b.score - a.score

function bm25(rows: Row[], query: string) {
  if (!rows.length) return []
  const average = rows.reduce((sum, row) => sum + row.length, 0) / rows.length || 1
  const weights = [...new Set(terms(query))].map(word => {
    const count = rows.filter(row => row.tf.has(word)).length
    return { word, idf: Math.log(1 + (rows.length - count + 0.5) / (count + 0.5)) }
  })
  return rows.map(({ passage, tf, length }) => {
    const adjustment = 1.2 * (0.25 + 0.75 * length / average)
    let score = 0
    for (const { word, idf } of weights) {
      const frequency = tf.get(word) ?? 0
      score += idf * frequency * 2.2 / (frequency + adjustment)
    }
    return { passage, score }
  }).filter(hit => hit.score > 0).sort(descending)
}

export function fuse(keyword: Hit[], semantic: Hit[]) {
  const scores = new Map<Passage, number>()
  for (const rank of [keyword, semantic]) {
    rank.forEach(({ passage }, i) => scores.set(passage, (scores.get(passage) ?? 0) + 1 / (60 + i + 1)))
  }
  return [...scores].map(([passage, score]) => ({ passage, score })).sort(descending)
}

export class RetrievalIndex {
  // Keys are stable passage objects from the reader. Removing a document frees its cache.
  private rows = new WeakMap<Passage, Row>()
  private vectors = new WeakMap<Passage, Float32Array>()
  private lastQuery?: { text: string; vector: Float32Array }

  keyword(passages: Passage[], selected: Set<string>, query: string) {
    const rows = passages.filter(p => selected.has(p.documentId)).map(p => {
      const row = this.rows.get(p) ?? prepare(p)
      this.rows.set(p, row)
      return row
    })
    return bm25(rows, query)
  }

  async search(passages: Passage[], selected: Set<string>, query: string, encode: Encoder,
               progress = (_done: number, _total: number) => {}, signal?: AbortSignal) {
    const eligible = passages.filter(p => selected.has(p.documentId))
    query = query.trim()
    if (!eligible.length || !query) return { keyword: [], semantic: [], hybrid: [] }
    const keyword = this.keyword(eligible, selected, query)
    const missing = eligible.filter(p => !this.vectors.has(p))
    progress(eligible.length - missing.length, eligible.length)
    for (let start = 0; start < missing.length; start += 8) {
      signal?.throwIfAborted()
      const batch = missing.slice(start, start + 8)
      const embeddings = await encode(batch.map(p => p.text))
      batch.forEach((p, i) => this.vectors.set(p, embeddings[i]))
      signal?.throwIfAborted()
      progress(eligible.length - missing.length + start + batch.length, eligible.length)
    }
    signal?.throwIfAborted()
    const vector = this.lastQuery?.text === query ? this.lastQuery.vector : (await encode([query]))[0]
    signal?.throwIfAborted()
    this.lastQuery = { text: query, vector }
    const semantic = eligible.map(passage => {
      const embedding = this.vectors.get(passage)!
      let score = 0
      for (let i = 0; i < vector.length; i++) score += vector[i] * embedding[i]
      return { passage, score }
    }).sort(descending)
    return { keyword, semantic, hybrid: fuse(keyword, semantic) }
  }
}

// Phase 4 will consume these records. Recheck scope before constructing any context.
export function buildContext(hits: Hit[], selected: Set<string>) {
  return hits.filter(h => selected.has(h.passage.documentId)).slice(0, 5).map(({ passage }) => ({
    documentId: passage.documentId, page: passage.page, startOffset: passage.startOffset,
    endOffset: passage.endOffset, text: passage.text
  }))
}
