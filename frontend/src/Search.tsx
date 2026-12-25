import { PrepareIndex } from './PrepareIndex'
import { Icon } from './Icons'
import { AnswerPanel } from './AnswerPanel'
import { ComparisonPanel } from './ComparisonPanel'
import { evidence, resolveSources, validateReport, type Comparison } from './comparison'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { api, ApiError } from './api'
import type { DocumentData } from './ingest'
import type { Passage } from './passages'
import { markIndexed } from './library'

type Props = { docs: DocumentData[]; excluded: Set<string>; current?: Passage; open: (p: Passage) => void }
type Hit = { passage: Passage; score: number }
type Match = Pick<Passage, 'documentId' | 'page' | 'startOffset'> & { score: number }
const modes = { keyword: 'Keyword', semantic: 'Semantic', hybrid: 'Hybrid' }

type Turn = {
  id: number
  question: string
  mode: keyof typeof modes
  ask: boolean
  timings?: string
  notice?: string
  hits?: Hit[]
  comparison?: Comparison
}

const prompts = [
  ['flag', 'What are the key dates and deadlines?'],
  ['result', 'Which costs and fees are listed?'],
  ['papers', 'What are the requirements?'],
] as const

const comparisons = [
  ['flag', 'Compare the deadlines.'],
  ['result', 'How do the fees differ?'],
  ['papers', 'Compare the cancellation terms.'],
] as const

// Show a window around the first matching word. The reader always gets the full passage.
function Snippet({ question, text }: { question: string; text: string }) {
  const words = question.match(/[\p{L}\p{N}]{4,}/gu)?.filter(w => !/^(what|when|which|were|does|have|that|with|from|this|documents|files|their)$/i.test(w))
  if (!words?.length) return <span>{text.slice(0, 260)}</span>
  const match = new RegExp('(?<![\\p{L}\\p{N}])(' + words.join('|') + ')(?![\\p{L}\\p{N}])', 'iu')
  const start = Math.max(0, text.search(match) - 45)
  const snippet = text.slice(start, start + 260)
  return <span>{start > 0 && '…'}{snippet.split(match).map((part, i) =>
    i % 2 ? <mark key={i}>{part}</mark> : part)}</span>
}

function Progress({ stage, cloud }: { stage: string; cloud: boolean }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const started = Date.now()
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return <div className="progress">
    <p role="status">{stage}</p>
    <div className="row"><progress aria-label="Search progress"/>{seconds}s</div>
    {cloud && <small>Large libraries can take several minutes. Retry with the same files to reuse completed batches.</small>}
  </div>
}

export function Search({ docs, excluded, current, open }: Props) {
  const [searchDraft, setSearchDraft] = useState('')
  const [comparisonDraft, setComparisonDraft] = useState('')
  const [mode, setMode] = useState<keyof typeof modes>('keyword')
  const [task, setTask] = useState<'ask' | 'find' | 'compare'>('ask')
  const comparing = task === 'compare'
  const asking = task === 'ask'
  const query = comparing ? comparisonDraft : searchDraft
  const setQuery = comparing ? setComparisonDraft : setSearchDraft
  const [turns, setTurns] = useState<Turn[]>([])
  const [stage, setStage] = useState('')
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  const sequence = useRef(0)
  const thread = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const selected = useMemo(() => docs.filter(d => !excluded.has(d.documentId)), [docs, excluded])
  const scope = selected.map(d => d.documentId)
  const numberOf = (id: string) => docs.findIndex(doc => doc.documentId === id) + 1
  const cloud = mode !== 'keyword'
  const pending = !!stage
  const canSubmit = scope.length >= (comparing ? 2 : 1) && !!query.trim()

  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    const parent = thread.current
    const latest = parent?.querySelector<HTMLElement>('.latest')
    const history = parent?.querySelector<HTMLElement>('.history')
    if (parent && latest && history) parent.scrollTop = latest.offsetTop - history.offsetHeight
  }, [turns])

  function append(turn: Turn) {
    setTurns(previous => [...previous.slice(-9), turn])
    setQuery('')
  }
  function cancel() {
    active.current?.abort()
    active.current = null
    setStage('')
    setError(cloud ? 'Search cancelled. Retry to reuse saved batches.' : 'Search cancelled.')
  }
  async function run(searchMode = mode) {
    const cloud = searchMode !== 'keyword'
    if (!canSubmit || active.current) return
    const controller = new AbortController()
    active.current = controller
    const question = query.trim()
    const turn: Turn = { id: ++sequence.current, question, mode: searchMode, ask: asking }
    setError('')
    const started = performance.now()
    setStage(cloud ? 'Preparing cloud search…' : 'Ranking passages…')
    try {
      const rows = selected.flatMap(d => d.readable.flatMap(page => page.passages))
      const passages = comparing ? rows.map(evidence) :
        rows.map(({ documentId, page, startOffset, text }) => ({ documentId, page, startOffset, text }))
      if (cloud) {
        await markIndexed(scope)
        controller.signal.throwIfAborted()
        setStage('Checking saved vectors, indexing new passages and ranking results…')
      }
      const requestResults = (method: keyof typeof modes) => api(comparing ? 'compare/evidence' : 'search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(method !== 'keyword' ? { 'X-ResearchLens-Consent': 'embed' } : {}) },
        body: JSON.stringify({ question, mode: method, selected: scope, passages }),
        signal: controller.signal
      })
      let response
      try {
        response = await requestResults(searchMode)
      } catch (e) {
        if (!cloud || !(e instanceof ApiError) || e.status !== 429) throw e
        controller.signal.throwIfAborted()
        turn.mode = 'keyword'
        turn.notice = 'Gemini reached its indexing quota. Showing keyword results.'
        setMode('keyword')
        setStage('Ranking passages with keyword search\u2026')
        response = await requestResults('keyword')
      }
      const data = await response.json()
      if (controller.signal.aborted) return
      if (cloud) {
        const labels: Record<string, string> = {
          queue: 'Index queue', vector_store: 'Vector storage', passage_embeddings: 'Passage embedding work',
          query_embedding: 'Question embedding', vector_query: 'Vector query', headers: 'Backend'
        }
        const stages = (response.headers.get('Server-Timing') || '').split(',').flatMap(value => {
          const match = value.trim().match(/^(\w+);dur=([\d.]+)$/)
          return match && labels[match[1]] ? [labels[match[1]] + ' ' + (+match[2] / 1000).toFixed(2) + ' s'] : []
        })
        turn.timings = ['Total ' + ((performance.now() - started) / 1000).toFixed(2) + ' s', ...stages].join(' · ')
      }
      if (comparing) {
        const sources = resolveSources(data.sources, rows)
        append({ ...turn, comparison: { sources, report: validateReport(data, scope, sources) } })
        return
      }
      const matches: Match[] = data
      const hits = matches.flatMap(hit => {
        const passage = rows.find(row => row.documentId === hit.documentId &&
          row.page === hit.page && row.startOffset === hit.startOffset)
        return passage ? [{ passage, score: hit.score }] : []
      })
      append({ ...turn, hits })
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Search failed.')
    } finally {
      if (active.current === controller) {
        active.current = null
        setStage('')
      }
    }
  }

  return <section aria-label="Passage search" className="search">
    {turns.length > 0 && <div className="thread" ref={thread}>
      <div className="bar history"><small className="row"><Icon name="chat" size={15}/>Conversation · {turns.length}</small>
        <button className="link" disabled={pending} onClick={() => { setTurns([]); setSearchDraft(''); setComparisonDraft(''); setError(''); input.current?.focus() }}>
          <Icon name="edit" size={15}/>Clear history
        </button>
      </div>
      {turns.map(({ id, question, mode, hits, comparison, notice, timings, ask }, index) => {
        const latest = index === turns.length - 1
        return <details className={'turn' + (latest ? ' latest' : '')} key={id} open={latest}>
          <summary>
            <small>{comparison ? 'Comparison' : ask ? 'You' : 'Passage search'}<Icon name="right" size={16}/></small>
            <span>{question}</span>
          </summary>
          {notice && <p role="status">{notice}</p>}
          {comparison && <ComparisonPanel initial={comparison} docs={selected}
            question={question} open={open} numberOf={numberOf} />}
          {ask && hits && hits.length > 0 && <AnswerPanel question={question} sources={hits.map(h => h.passage)}
            scope={scope} open={open} numberOf={numberOf} />}
          {hits && <>
            <div className="results-heading">
              <h3 role="status">{hits.length ? 'Top passages' : 'No matching passages. Try a different keyword.'}</h3>
              {hits.length > 0 && scope.length === 1 && <small>{selected[0].filename}</small>}
            </div>
            <ol className="result-cards">{hits.map(({ passage: p }) => {
              const heading = p.text.match(/^(?:chapter|section|unit|module|appendix)\s+(?:[0-9]+(?:\.[0-9]+)*|[IVXLCDM]+|[A-Z])(?:[.:–—-]\s+[^\n.!?]{1,65})?(?=\s*\n|$)/i)?.[0]
              return <li key={p.documentId + '/' + p.page + '/' + p.startOffset}>
                <button aria-current={current === p ? true : undefined} onClick={() => open(p)}>
                  <strong>{p.ocr && 'OCR · '}p. {p.page}{scope.length > 1 && <em>{p.filename}</em>}<Icon name="external" size={14}/></strong>
                  {heading && <b className="section-name">{heading}</b>}
                  <Snippet question={question} text={p.text}/>
                </button>
              </li>
            })}</ol>
            {!!hits.length && <details className="rank-details"><summary>Ranking details</summary>
              {hits.map(({ passage: p, score }, i) => <p key={i}>#{i + 1} · PDF {numberOf(p.documentId)} · p. {p.page} · {modes[mode]} {score.toFixed(4)}</p>)}
            </details>}
          </>}
          {timings && <details className="rank-details"><summary>Search timing</summary><p>{timings}</p></details>}
        </details>
      })}
    </div>}
    <div className={turns.length ? 'dock' : 'starter'}>
      {!turns.length && <h2>{!scope.length ? 'Choose a document' : comparing ? 'What would you like to compare?' : asking ? 'What would you like to ask?' : 'What are you looking for?'}</h2>}
      <form className="composer" onSubmit={e => { e.preventDefault(); void run() }}>
        {pending && <Progress stage={stage} cloud={cloud}/>}
        {pending && cloud && <button className="link" type="button" onClick={() => {
          cancel()
          setMode('keyword')
          void run('keyword')
        }}>Use Keyword now</button>}
        {error && <div className="bar warning" role="alert">
          {error}<button className="link" type="submit">Retry</button>
        </div>}
        <div className="actions" role="group" aria-label="Choose a task">
          <button type="button" aria-label="Ask mode" disabled={pending} aria-pressed={asking} onClick={() => { setError(''); setTask('ask') }}>
            <Icon name="quote" size={16}/>Ask
          </button>
          <button type="button" disabled={pending} aria-pressed={task === 'find'} onClick={() => { setError(''); setTask('find') }}>
            <Icon name="search" size={16}/>Find passages
          </button>
          <button type="button" disabled={pending} aria-pressed={comparing} onClick={() => { setError(''); setTask('compare') }}>
            <Icon name="compare" size={16}/>Compare
          </button>
        </div>
        {!scope.length ? <small>Select at least one PDF to search.</small> : comparing && scope.length < 2 && <small>Select at least two PDFs to compare.</small>}
        <div className="question">
          <textarea ref={input} rows={1} role="searchbox" enterKeyHint="send" placeholder={comparing ? 'Enter a topic to compare…' : asking ? 'Ask about your documents\u2026' : 'Enter a question or keywords…'} aria-label={asking ? 'Ask a question' : comparing ? 'Comparison topic' : 'Search passages'}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                event.currentTarget.form?.requestSubmit()
              }
            }}
            maxLength={512} value={query} readOnly={pending} onChange={e => { setError(''); setQuery(e.target.value) }} />
          <div className="bar">
            <details className="search-options">
              <summary><Icon name="settings" size={15}/><span>Search options</span>{cloud && <em>{modes[mode]}</em>}</summary>
              <div className="modes" role="group" aria-label="Search method">{(Object.keys(modes) as (keyof typeof modes)[]).map(key =>
                <button type="button" disabled={pending} key={key} aria-pressed={key === mode}
                  onClick={() => { setError(''); setMode(key) }}>{modes[key]}</button>
              )}</div>
              {!!scope.length && <PrepareIndex documents={selected}/>}
            </details>
            {pending ? <Button key="cancel" type="button" variant="outline" onClick={cancel}>Cancel</Button> :
              <Button key="submit" type="submit" disabled={!canSubmit}>
                {asking ? 'Ask' : cloud ? 'Search with Gemini' : comparing ? 'Build comparison' : 'Search'}<Icon name="arrow" size={16}/>
              </Button>}
          </div>
        </div>
        <small>{docs.length === 1 ? (scope.length ? '1 PDF selected' : 'No PDF selected') : scope.length + ' of ' + docs.length + ' PDFs selected'} · {cloud
          ? 'Gemini receives your question and unindexed text. Qdrant Cloud stores vectors and random IDs. Use public, non-sensitive documents only.'
          : asking ? '' : 'Keyword search runs without AI.'}{asking && ' Sends your question and up to 5 matching excerpts to Gemini.'}</small>
      </form>
      {!turns.length && !!scope.length && <div className="prompts">
        <small>Try a question</small>
        {(comparing ? comparisons : prompts).map(([icon, q]) =>
          <button key={q} disabled={pending} onClick={() => { setQuery(q); setError(''); input.current?.focus() }}>
            <Icon name={icon} size={17}/><span>{q}</span><Icon name="forward" size={14}/>
          </button>)}
      </div>}
    </div>
  </section>
}
