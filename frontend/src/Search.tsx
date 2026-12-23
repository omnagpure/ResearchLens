import { AnswerPanel } from './AnswerPanel'
import { ComparisonPanel } from './ComparisonPanel'
import { evidence, resolveSources, validateReport, type Comparison } from './comparison'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { api, checked } from './api'
import type { DocumentData } from './ingest'
import type { Passage } from './passages'
import { markIndexed } from './library'

type Props = { docs: DocumentData[]; excluded: Set<string>; open: (p: Passage) => void }
type Hit = { passage: Passage; score: number }
type Match = Pick<Passage, 'documentId' | 'page' | 'startOffset'> & { score: number }
const modes = { keyword: 'BM25', semantic: 'Semantic', hybrid: 'Hybrid' }

export function Search({ docs, excluded, open }: Props) {
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<keyof typeof modes>('keyword')
  const [hits, setHits] = useState<Hit[]>()
  const [comparing, setComparing] = useState(false)
  const [comparison, setComparison] = useState<Comparison>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  const selected = useMemo(() => docs.filter(d => !excluded.has(d.documentId)), [docs, excluded])
  const scope = selected.map(d => d.documentId)
  const numberOf = (id: string) => docs.findIndex(doc => doc.documentId === id) + 1
  const cloud = mode !== 'keyword'

  useEffect(() => () => active.current?.abort(), [])

  function reset() {
    active.current?.abort()
    active.current = null
    setHits(undefined)
    setComparison(undefined)
    setError('')
    setPending(false)
  }

  async function run() {
    reset()
    const controller = new AbortController()
    active.current = controller
    setPending(true)
    try {
      const rows = selected.flatMap(d => d.readable.flatMap(page => page.passages))
      const passages = comparing ? rows.map(evidence) :
        rows.map(({ documentId, page, startOffset, text }) => ({ documentId, page, startOffset, text }))
      if (cloud) {
        const status = await checked(await fetch(api('health'), { signal: controller.signal }))
        if (!(await status.json()).vectors) throw Error('Cloud search is not configured. Use BM25.')
        await markIndexed(scope)
      }
      const response = await checked(await fetch(api(comparing ? 'compare/evidence' : 'search'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(cloud ? { 'X-ResearchLens-Consent': 'embed' } : {}) },
        body: JSON.stringify({ question: query.trim(), mode, selected: scope, passages }),
        signal: controller.signal, cache: 'no-store', redirect: 'error'
      }))
      const data = await response.json()
      if (controller.signal.aborted) return
      if (comparing) {
        const sources = resolveSources(data.sources, rows)
        setComparison({ sources, report: validateReport(data, scope, sources) })
        return
      }
      const matches: Match[] = data
      setHits(matches.flatMap(hit => {
        const passage = rows.find(row => row.documentId === hit.documentId &&
          row.page === hit.page && row.startOffset === hit.startOffset)
        return passage ? [{ passage, score: hit.score }] : []
      }))
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Search failed.')
    } finally {
      if (!controller.signal.aborted) setPending(false)
    }
  }

  return <section aria-label="Passage search" className="search">
    <div className="actions" role="group" aria-label="Research mode">
      <button aria-pressed={!comparing} onClick={() => { reset(); setComparing(false) }}>Find passages</button>
      <button aria-pressed={comparing} onClick={() => { reset(); setComparing(true) }}>Compare papers</button>
    </div>
    {comparing && <p className="compare-tip">{scope.length < 2 ? 'Select at least two PDFs to compare.' :
      'Ask for a shared dataset, split and metric. Each selected paper gets its own column.'}</p>}
    <form onSubmit={e => { e.preventDefault(); if (!pending) void run() }}>
      <input type="search" placeholder={comparing ? 'Compare SQuAD 2.0 test F1 for BERT-Large and RoBERTa' : 'Ask about the selected papers'} aria-label="Search passages"
        maxLength={512} value={query} onChange={e => { reset(); setQuery(e.target.value) }} />
      {pending ? <Button type="button" variant="outline" onClick={reset}>Cancel</Button> :
        <Button disabled={scope.length < (comparing ? 2 : 1) || !query.trim()}>
          {cloud ? 'Search with Gemini' : comparing ? 'Build comparison' : 'Search'}</Button>}
    </form>
    <div className="bar filters">
      <div className="modes">{(Object.keys(modes) as (keyof typeof modes)[]).map(key =>
        <button key={key} aria-pressed={key === mode} onClick={() => { reset(); setMode(key) }}>{modes[key]}</button>
      )}</div>
      <small>{scope.length} of {docs.length} PDFs selected</small>
    </div>
    <p>{cloud
      ? 'Search with Gemini sends the question and any unindexed selected text to Gemini. Qdrant Cloud stores vectors and random document IDs. Use only public, non-sensitive documents.'
      : 'BM25 searches selected text on the Python server without calling an AI provider.'}</p>
    {pending && <p role="status">{cloud
      ? 'Checking vectors and ranking passages… Large libraries may take several minutes as Gemini requests are paced. Completed batches are reused if you cancel and retry.'
      : 'Ranking passages…'}</p>}
    {error && <p className="warning" role="alert">{error}</p>}
    {comparison && <ComparisonPanel initial={comparison} docs={selected}
      question={query.trim()} open={open} numberOf={numberOf} />}
    {hits && hits.length > 0 && <AnswerPanel question={query.trim()} sources={hits.map(h => h.passage)}
      scope={scope} open={open} numberOf={numberOf} />}
    {hits && <>
      <p role="status">{hits.length ? 'Top passages' : 'No matching passages.'}</p>
      <ol>{hits.map(({ passage: p, score }, i) =>
        <li key={p.documentId + '/' + p.page + '/' + p.startOffset}>
          <button onClick={() => open(p)}>
            <strong>{i + 1}. PDF {numberOf(p.documentId)} · {p.filename} · p. {p.page}</strong>
            <small>{modes[mode]} {score.toFixed(4)}</small>
            <span>{p.text}</span>
          </button>
        </li>
      )}</ol>
    </>}
  </section>
}
