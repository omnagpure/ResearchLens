import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icons'
import { Button } from '@/components/ui/button'
import { api, generationSignal } from './api'
import { evidence, fields, kinds, readComparison, type Comparison } from './comparison'
import type { DocumentData } from './ingest'
import type { Passage } from './passages'

type Props = {
  initial: Comparison
  question: string
  docs: DocumentData[]
  numberOf: (id: string) => number
  open: (p: Passage) => void
}

export function ComparisonPanel({ initial, question, docs, numberOf, open }: Props) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof readComparison>>>()
  const [layout, setLayout] = useState<'table' | 'sources'>('table')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const scope = docs.map(d => d.documentId)
  const { sources } = initial
  const { rows, pairs, rejected } = result?.report ?? initial.report
  const populated = (Object.keys(fields) as (keyof typeof fields)[]).filter(key => rows.some(row => row[key]))
  const metrics = rows.some(row => row.metric || row.dataset || row.score)
  const excerpts = scope.map(id => sources.filter(p => p.documentId === id))
  const coverage = metrics ? rows.filter(row => Object.keys(row).length > 0).length :
    excerpts.filter(group => group.length).length
  const label = (i: number) => 'PDF ' + numberOf(scope[i])

  async function enrich() {
    if (active.current || sources.some(p => !scope.includes(p.documentId))) return
    const controller = new AbortController()
    active.current = controller
    setPending(true)
    setError('')
    try {
      const response = await api('compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-ResearchLens-Consent': 'compare' },
        body: JSON.stringify({ question, selected: scope, passages: sources.map(evidence) }),
        signal: generationSignal(controller.signal)
      })
      const next = await readComparison(response, scope, sources)
      if (!controller.signal.aborted) setResult(next)
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Comparison failed.')
    } finally {
      setPending(false)
      active.current = null
    }
  }

  function citation(index: number, full = false) {
    const p = sources[index]
    const name = 'PDF ' + numberOf(p.documentId) + ' · ' + p.filename + ' · page ' + p.page + (p.ocr ? ' · OCR' : '')
    return <button key={index} className="cite" onClick={() => open(p)} title={name}
      aria-label={'Open ' + name + ', excerpt ' + (index + 1)}>
      {full && 'PDF ' + numberOf(p.documentId) + ' · '}p. {p.page}{p.ocr && ' · OCR'}<Icon name="external" size={12}/>
    </button>
  }

  return <section className="comparison" aria-label="Document comparison">
    <div className="bar flex-wrap">
      <h2>Document comparison</h2>
      <small>{coverage} of {docs.length} documents with sources</small>
    </div>
    <p className="summary" role="status">{!coverage
      ? 'No supported values found. Try a phrase from the documents.'
      : metrics ? 'Select a page to verify a value. Missing entries have no supporting text.'
      : 'Select a page link to read the full passage.'}</p>
    {sources.some(p => p.ocr) && <p className="ocr-note">Check OCR text and numbers against the original scans.</p>}
    <div className="comparison-views" role="group" aria-label="Comparison view">
      <button aria-pressed={layout === 'table'} onClick={() => setLayout('table')}>Side by side</button>
      <button aria-pressed={layout === 'sources'} onClick={() => setLayout('sources')}>Sources by PDF</button>
    </div>
    {layout === 'sources' ? <div className="comparison-sources">
      {docs.map((doc, i) => <section key={doc.documentId}>
        <h3>{doc.filename}</h3>
        {excerpts[i].length ? excerpts[i].map(p => <blockquote key={sources.indexOf(p)}>
          {citation(sources.indexOf(p))}<p>{p.text}</p>
        </blockquote>) : <p>No matching passage</p>}
      </section>)}
    </div> : <div className={metrics ? 'matrix' : 'matrix excerpts'} role="region" aria-label="Comparison table" tabIndex={0}>
      <table style={metrics ? undefined : { minWidth: `calc(${docs.length} * min(225px, 46cqi))` }}>
        <thead><tr>
          {metrics && <th scope="col">Detail</th>}
          {docs.map((d, i) => <th scope="col" key={d.documentId}>
            <span>{label(i)}</span>{d.filename}
          </th>)}
        </tr></thead>
        <tbody>{!metrics && <tr>
          {excerpts.map((group, i) => <td key={scope[i]}>
            {populated.map(field => {
              const cell = rows[i][field]
              return cell && <div key={field}>
                <strong>{fields[field]}</strong> {citation(cell.index)}
                <p>{cell.quote}</p>
              </div>
            })}
            {group.length ? group.map(p => <div key={sources.indexOf(p)}>
              {citation(sources.indexOf(p))}
              <p>{p.text}</p>
            </div>) : <span className="missing">No matching passage</span>}
          </td>)}
        </tr>}
        {metrics && populated.map(field =>
          <tr key={field} className={field === 'score' ? 'score' : undefined}>
            <th scope="row">{fields[field]}</th>
            {rows.map((row, i) => {
              const cell = row[field]
              return <td key={scope[i]}>{cell
                ? <><span>{cell.quote}</span> {citation(cell.index)}</>
                : <span className="missing">Missing</span>}</td>
            })}
          </tr>
        )}</tbody>
      </table>
    </div>}
    {metrics && pairs.map(pair => <div className={'interpretation ' + pair.kind} key={pair.left + '-' + pair.right}>
      <div className="bar flex-wrap">
        <strong>{kinds[pair.kind]}</strong>
        <small>{label(pair.left)} vs {label(pair.right)}</small>
      </div>
      <p>{pair.note}</p>
      <div className="mt-2 flex flex-wrap gap-2">{pair.refs.map(i => citation(i, true))}</div>
    </div>)}
    {coverage === 1 && <p>Only one document has a match. Try another search term.</p>}
    {!!sources.length && <>
      {metrics && layout === 'table' && <details className="evidence-list">
        <summary>Review {sources.length} selected excerpts</summary>
        {sources.map((p, i) => <div key={i}>
          <strong>S{i+1} · {p.filename}</strong> {citation(i, true)}
          <p>{p.text}</p>
        </div>)}
      </details>}
      <div className="assist">
        <div>
          <strong>{result ? 'Gemini review complete' : 'Check for more details'}</strong>
          <p>Asking Gemini Flash sends your question and up to {sources.length} excerpts for review.
            Use public, non-sensitive documents only.</p>
        </div>
        {pending ? <Button variant="outline" onClick={() => active.current?.abort()}>Cancel review</Button>
          : <Button onClick={enrich}>{result ? 'Review again' : 'Review with Gemini'}</Button>}
      </div>
    </>}
    <div role="status">
      {pending && <p>Checking the excerpts for additional evidence…</p>}
      {error && <p className="warning">{error} Your comparison is still available.</p>}
      {result?.fallbackModel && <p>Used {result.fallbackModel} because the primary model reached its quota.</p>}
      {!!result?.omitted && <p>{result.omitted} excerpts omitted from AI review to fit the prompt limit.</p>}
      {result && !populated.length && <p>No additional details could be verified.</p>}
      {!!rejected && <p className="warning">Some values failed verification and were withheld.</p>}
    </div>
  </section>
}
