import { useEffect, useMemo, useRef, useState } from 'react'
import type { DocumentData } from './ingest.ts'
import type { Passage } from './passages.ts'
import { RetrievalIndex, buildContext, type Method, type Hit } from './retrieval.ts'
import { startEncoder } from './workerClient.ts'

type Props = { docs: DocumentData[]; excluded: Set<string>; open: (passage: Passage) => void }
type Ranks = Record<Method, Hit[]>
const modes = { hybrid: 'Hybrid', keyword: 'BM25', semantic: 'Semantic' } as const

export function Search({ docs, excluded, open }: Props) {
  const [index] = useState(() => new RetrievalIndex())
  const client = useRef<ReturnType<typeof startEncoder> | null>(null)
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [method, setMethod] = useState<Method>('hybrid')
  const [ranked, setRanked] = useState<{ scope: Set<string>; query: string; ranks: Ranks }>()
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)
  const scope = useMemo(() => new Set(docs.map(d => d.documentId).filter(id => !excluded.has(id))), [docs, excluded])
  const passages = useMemo(() => docs.flatMap(d => d.readable.flatMap(p => p.passages)), [docs])
  const keyword = useMemo(() => query ? index.keyword(passages, scope, query) : [], [index, query, passages, scope])
  const ranks = ranked?.scope === scope && ranked.query === query ? ranked.ranks : undefined
  const shown = method === 'keyword' || failed ? keyword : ranks?.[method]
  const hits = shown?.slice(0, 5) ?? []
  const context = buildContext(hits, scope)

  useEffect(() => () => client.current?.stop(), [])
  useEffect(() => { setRanked(undefined) }, [scope, query])
  useEffect(() => {
    if (!query || !scope.size || failed || method === 'keyword' || ranks) return
    const controller = new AbortController()
    const signal = controller.signal
    async function search() {
      try {
        client.current ??= startEncoder()
        const result = await index.search(passages, scope, query, client.current.encode, (n, total) => {
          setStatus(n === total ? 'Ranking passages…' : 'Embedding passages · ' + n + ' / ' + total)
        }, signal)
        if (!signal.aborted) setRanked({ scope, query, ranks: result })
      } catch {
        if (!signal.aborted) {
          client.current?.stop()
          client.current = null
          setFailed(true)
          setMethod('keyword')
        }
      }
    }
    void search()
    return () => controller.abort()
  }, [index, query, passages, scope, failed, method, ranks])

  return <section aria-label="Passage search" className="search">
    <form onSubmit={e => { e.preventDefault(); setQuery(draft.trim()) }}>
      <input type="search" placeholder="Search passages in selected PDFs" aria-label="Search passages"
        value={draft} maxLength={512} onChange={e => { setDraft(e.target.value); if (!e.target.value.trim()) setQuery('') }} />
      <button className="primary" disabled={!scope.size || !draft.trim()}>Search</button>
    </form>
    <div className="bar filters">
      <div className="modes">{(Object.keys(modes) as Method[]).map(mode =>
        <button key={mode} aria-pressed={method === mode} onClick={() => {
          setMethod(mode)
          if (mode !== 'keyword') setFailed(false)
        }}>{modes[mode]}</button>)}</div>
      <small>{scope.size ? scope.size + ' of ' + docs.length + ' PDFs selected' : 'Select at least one PDF to search.'}</small>
    </div>
    {failed && <p className="warning">Local model unavailable. Showing BM25 results. Run npm run model and retry Hybrid.</p>}
    {query && !!scope.size && <>
      <p role="status">{!shown ? status : hits.length ? 'Top passages for “' + query + '”' : 'No matching passages.'}</p>
      <ol>{hits.map(({ passage: p, score }, i) => <li key={p.documentId + '/' + p.page + '/' + p.startOffset}>
        <button onClick={() => open(p)}>
          <strong>{i + 1}. PDF {docs.findIndex(d => d.documentId === p.documentId) + 1} · {p.filename} · p. {p.page}</strong>
          <small>{modes[method]} {score.toFixed(4)}</small>
          <span>{p.text}</span>
        </button>
      </li>)}</ol>
      {!!context.length && <details>
        <summary>Model context preview · {context.length} passages · stays local</summary>
        {context.map(c => <p key={c.documentId + '/' + c.page + '/' + c.startOffset}>
          <strong>PDF {docs.findIndex(d => d.documentId === c.documentId) + 1} · p. {c.page} </strong>{c.text}
        </p>)}
      </details>}
    </>}
  </section>
}
