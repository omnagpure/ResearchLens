import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icons'
import { Button } from '@/components/ui/button'
import { api, generationSignal } from './api'
import type { Passage } from './passages'
import { readAnswer, type Citation, type Result } from './stream'

type Props = {
  question: string
  sources: Passage[]
  scope: string[]
  open: (passage: Passage) => void
  numberOf: (id: string) => number
}

export function AnswerPanel({ question, sources, scope, open, numberOf }: Props) {
  const [claims, setClaims] = useState<Citation[]>([])
  const [result, setResult] = useState<Result>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [timing, setTiming] = useState('')
  const [omitted, setOmitted] = useState(0)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  async function ask() {
    if (active.current || sources.some(p => !scope.includes(p.documentId))) return
    const controller = new AbortController()
    active.current = controller
    const started = performance.now()
    let streamStart: number | undefined
    setTiming('')
    setPending(true)
    setError('')
    setOmitted(0)
    setClaims([])
    setResult(undefined)
    try {
      const passages = sources.map(({ documentId, page, startOffset, text }) => ({ documentId, page, startOffset, text }))
      const response = await api('answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-ResearchLens-Consent': 'answer' },
        body: JSON.stringify({ question, selected: scope, passages }),
        signal: generationSignal(controller.signal)
      })
      const outcome = await readAnswer(response, question, sources, count => {
        streamStart = performance.now()
        setOmitted(count)
      }, claim =>
        setClaims(previous => [...previous, claim]))
      if (!controller.signal.aborted) setResult(outcome)
    } catch (e) {
      setClaims([])
      setError(controller.signal.aborted ? 'Stopped waiting for the answer.' :
        e instanceof Error ? e.message : 'No verified answer received.')
    } finally {
      const end = performance.now()
      const seconds = (ms: number) => (ms / 1000).toFixed(2) + ' s'
      setTiming('Total ' + seconds(end - started) + (streamStart === undefined ? '' :
        ' · Waiting for stream ' + seconds(streamStart - started) +
        ' · Generation and verification stream ' + seconds(end - streamStart)))
      setPending(false)
      active.current = null
    }
  }

  return <div className="answer">
    <div className="bar">
      <strong className="row"><Icon name="quote"/>{result && claims.length ? 'Cited answer' : 'Ask about these passages'}</strong>
      {pending ? <Button variant="outline" onClick={() => active.current?.abort()}>Cancel answer</Button>
        : <Button onClick={ask}>Ask Gemini Flash</Button>}
    </div>
    <p>Gemini receives your question and up to {sources.length} {sources.length === 1 ? 'excerpt' : 'excerpts'}.
      Use public, non-sensitive material only.</p>
    <details>
      <summary>Preview the evidence</summary>
      <p>{question}</p>
      {sources.map((p, i) => <p key={i}><strong>S{i+1} · PDF {numberOf(p.documentId)} · p. {p.page}{p.ocr && ' · OCR'}</strong> {p.text}</p>)}
    </details>
    {timing && <details><summary>Answer timing</summary><p>{timing}</p></details>}
    <div role="status">
      {pending && <p>Checking the selected evidence…</p>}
      {result?.fallbackModel && <p>Used {result.fallbackModel} as the backup model.</p>}
      {error && <p className="warning">{error}</p>}
      {!!omitted && <p>{omitted} excerpts omitted to fit the prompt limit.</p>}
      {claims.map(({ index, quote }, i) => {
        const p = sources[index]
        return <blockquote key={i}>
          <p>“{quote}”</p>
          <button className="link" onClick={() => open(p)}>
            <Icon name="papers" size={15}/>PDF {numberOf(p.documentId)} · {p.filename} · page {p.page}{p.ocr && ' · OCR'}<Icon name="external" size={14}/>
          </button>
        </blockquote>
      })}
      {result && <>
        {!claims.length && <p className="refusal">{result.rejected
          ? 'No answer could be verified against the selected passages.'
          : 'The selected passages do not contain enough evidence to answer this question.'}</p>}
        {!!result.missing.length && <p>Missing evidence for {result.missing.map(s => '“' + s + '”').join(', ')}.</p>}
        {!!result.rejected && <p className="warning">Some returned material failed verification and was withheld.</p>}
      </>}
    </div>
  </div>
}
