import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { markIndexed } from './library'
import type { DocumentData } from './ingest'

export function PrepareIndex({ documents }: { documents: DocumentData[] }) {
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  async function prepare() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setStatus('Preparing selected PDFs…')
    const started = performance.now()
    try {
      const selected = documents.map(d => d.documentId)
      const passages = documents.flatMap(d => d.readable.flatMap(page => page.passages.map(
        ({ documentId, page, startOffset, text }) => ({ documentId, page, startOffset, text })
      )))
      await markIndexed(selected)
      controller.signal.throwIfAborted()
      await api('index', {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-ResearchLens-Consent': 'embed' },
        body: JSON.stringify({ selected, passages })
      })
      setStatus('Selected PDFs ready for hybrid search in ' + ((performance.now() - started) / 1000).toFixed(1) + ' s.')
    } catch (error) {
      setStatus(controller.signal.aborted ? 'Preparation stopped. Completed batches can be reused.' :
        error instanceof Error ? error.message : 'Preparation failed.')
    } finally {
      setBusy(false)
      active.current = null
    }
  }

  return <details className="rank-details">
    <summary>Prepare for hybrid search</summary>
    <p>Send unindexed passages from the {documents.length} selected {documents.length === 1 ? 'PDF' : 'PDFs'} to Gemini now.
      Qdrant stores their vectors and random IDs. Use public, non-sensitive documents only.</p>
    <button className="link" type="button" onClick={busy ? () => active.current?.abort() : prepare}>
      {busy ? 'Cancel preparation' : 'Prepare selected PDFs'}
    </button>
    {status && <p role="status">{status}</p>}
  </details>
}
