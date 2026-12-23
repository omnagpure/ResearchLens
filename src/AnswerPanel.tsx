import { useEffect, useRef, useState } from 'react'
import { bytes, maxQuestion, prepare, verify, type Answer } from './grounding.ts'
import type { Hit } from './retrieval.ts'
import type { Passage } from './passages.ts'

type Props = {
  query: string
  hits: Hit[]
  scope: Set<string>
  open: (p: Passage) => void
  numberOf: (id: string) => number
}

const unavailable = 'The answer service is offline. Start npm run dev:ai and open the local Worker URL. Search still works.'
const errors: Record<string, string> = {
  unconfigured: unavailable,
  size: 'The request is too large. Try a shorter question or fewer documents.',
  provider: 'Cloudflare could not generate an answer. You can retry manually.',
  unverified: 'The response could not be verified. Inspect the search results or retry.',
  consent: 'This request did not pass the origin and consent checks.',
  busy: 'The answer rate limit was reached. Local search remains available.',
  daily: 'Cloudflare’s daily free allocation is exhausted. Local search remains available.'
}

// Retain quota state across changes of question or selection, never document data.
let cooldown = { until: 0, message: '' }

export function AnswerPanel({ query, hits, scope, open, numberOf }: Props) {
  const { input, sources, omitted } = prepare(query, hits, scope)
  const [answer, setAnswer] = useState<Answer>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [until, setUntil] = useState(() => cooldown.until > Date.now() ? cooldown.until : 0)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => { active.current?.abort() }, [])
  useEffect(() => {
    if (!until) return
    const timer = setTimeout(() => setUntil(0), Math.max(0, until - Date.now()))
    return () => clearTimeout(timer)
  }, [until])

  async function ask() {
    if (active.current || cooldown.until > Date.now()) return
    const controller = new AbortController()
    active.current = controller
    setPending(true)
    setError('')
    setAnswer(undefined)
    try {
      const response = await fetch('/api/answer', {
        method: 'POST',
        body: JSON.stringify(input),
        headers: { 'Content-Type': 'application/json', 'X-ResearchLens-Consent': 'yes' },
        cache: 'no-store', redirect: 'error', credentials: 'omit',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45000)])
      })
      if (!response.headers.get('content-type')?.includes('application/json')) {
        setError(unavailable)
        return
      }
      const raw = await response.json()
      if (controller.signal.aborted) return
      if (!response.ok) {
        const message = errors[raw?.error] ?? errors.provider
        if (response.status === 429) {
          const seconds = Number(response.headers.get('Retry-After')) || 60
          cooldown = { until: Date.now() + seconds * 1000, message }
          setUntil(cooldown.until)
        } else setError(message)
        return
      }
      const verified = verify(raw, input)
      if (Number.isInteger(raw.rejected) && raw.rejected > 0) verified.rejected += raw.rejected
      setAnswer(verified)
    } catch {
      if (!controller.signal.aborted) setError('No verified answer received. Check the connection or retry manually.')
    } finally {
      active.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  if (bytes(query) > maxQuestion) return <p className="warning">Shorten your question to 1 KiB to request an answer.</p>
  if (!sources.length) return <p>No selected passage is available to support an answer. Nothing was sent.</p>
  return <div className="answer">
    <div className="bar">
      <strong>Answer from selected papers</strong>
      {pending
        ? <button onClick={() => { active.current?.abort(); setPending(false); setError('Stopped waiting for an answer.') }}>Cancel</button>
        : <button className="primary" disabled={!!until} onClick={ask}>Ask Cloudflare AI</button>}
    </div>
    <p>Clicking Ask sends this question and {sources.length} selected {sources.length === 1 ? 'excerpt' : 'excerpts'} to Cloudflare Workers AI.
      Excerpts may contain sensitive text. Files and filenames stay local.</p>
    <details>
      <summary>Preview what will be shared</summary>
      <p><strong>Question</strong> · {input.question}</p>
      {sources.map(({ evidence: e }) => <p key={e.id}><strong>{e.id} · p. {e.page}</strong> {e.text}</p>)}
    </details>
    {!!omitted && <p className="warning">{omitted} passages omitted to fit the 8 KiB prompt limit. Coverage may be incomplete.</p>}
    <div role="status">
      {pending && <p>Checking the selected evidence…</p>}
      {!!until && <p className="warning">{cooldown.message} Retry after {new Date(until).toLocaleString()}.</p>}
      {error && <p className="warning">{error}</p>}
      {answer && <>
        {!answer.claims.length && <p className="refusal">{answer.rejected
          ? 'No answer could be verified against these excerpts.'
          : 'The selected excerpts do not provide enough evidence to answer this question.'}</p>}
        {answer.claims.map(({ id, quote }, i) => {
          const p = sources.find(s => s.evidence.id === id)!.passage
          return <blockquote key={i}>
            <p>“{quote}”</p>
            <button className="link" onClick={() => open(p)}>
              [{id}] PDF {numberOf(p.documentId)} · {p.filename} · page {p.page} ↗
            </button>
          </blockquote>
        })}
        {!!answer.missing.length && <p>Missing evidence for {answer.missing.map(part => '“' + part + '”').join(', ')}.</p>}
        {!!answer.rejected && <p className="warning">Some returned material failed the citation or format checks and was withheld.</p>}
      </>}
    </div>
  </div>
}
