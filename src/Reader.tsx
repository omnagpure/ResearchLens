import { useEffect, useRef, useState } from 'react'
import type { RenderTask } from 'pdfjs-dist'
import type { DocumentData } from './ingest.ts'
import type { Passage } from './passages.ts'

function Original({ doc, passage }: { doc: DocumentData; passage: Passage }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [status, setStatus] = useState('Rendering page…')
  useEffect(() => {
    let disposed = false
    let task: RenderTask | undefined
    async function render() {
      const page = await doc.pdf.getPage(passage.page)
      if (disposed || !canvas.current) return
      const natural = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: 1600 / Math.max(natural.width, natural.height) })
      canvas.current.width = Math.ceil(viewport.width)
      canvas.current.height = Math.ceil(viewport.height)
      task = page.render({ canvas: canvas.current, viewport })
      await task.promise
      if (!disposed) setStatus('')
    }
    render().catch(() => { if (!disposed) setStatus('Page preview unavailable. The extracted text is still readable.') })
    return () => { disposed = true; task?.cancel() }
  }, [doc, passage.page])

  return <div className="preview">
    {status && <p role="status">{status}</p>}
    <div className="paper" hidden={!!status}>
      <canvas ref={canvas} aria-label={'Original PDF page ' + passage.page}/>
      {passage.regions.map((r, i) => <i key={i} aria-hidden="true" style={{
        left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.width * 100 + '%', height: r.height * 100 + '%'
      }} />)}
    </div>
  </div>
}

export function Reader({ doc, target, onNavigate }: { doc: DocumentData; target?: Passage; onNavigate: () => void }) {
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState(0)
  const current = target ? doc.readable.findIndex(p => p.page === target.page) : index
  const page = doc.readable[current]
  const passage = target ?? page.passages[selected]
  function go(next: number, choice = 0) { onNavigate(); setSelected(choice); setIndex(next) }
  const chosen = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (target && chosen.current) {
      const parent = chosen.current.parentElement!
      parent.scrollTop = chosen.current.offsetTop - 12
    }
  }, [target])
  return <section className="reader">
    <div className="bar tools">
      <strong>{doc.filename}</strong>
      <div className="pager">
        <button disabled={!current} onClick={() => go(current - 1)} aria-label="Previous readable page">‹</button>
        <select aria-label="PDF page" value={current} onChange={e => go(Number(e.target.value))}>
          {doc.readable.map((p, i) => <option key={p.page} value={i}>Page {p.page}</option>)}
        </select>
        <button disabled={current === doc.readable.length - 1} onClick={() => go(current + 1)} aria-label="Next readable page">›</button>
      </div>
    </div>
    <div className="panes">
      <div className="passages" key={page.page}>
        <h2>Passages · {page.passages.length}</h2>
        {page.passages.map((p, i) =>
          <button key={p.startOffset} ref={passage === p ? chosen : undefined} aria-pressed={passage === p} onClick={() => go(current, i)}>
            <small>{i + 1} / {page.passages.length} · Offsets [{p.startOffset}, {p.endOffset})</small>
            <span>{p.text}</span>
          </button>)}
        {!passage.regions.length && <p className="warning">No highlight coordinates for this passage.</p>}
      </div>
      <Original key={'preview-' + page.page} doc={doc} passage={passage} />
    </div>
  </section>
}
