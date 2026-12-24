import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icons'
import type { RenderTask } from 'pdfjs-dist'
import type { DocumentData } from './ingest.ts'
import type { Passage } from './passages.ts'

// A second click on the same citation should reveal it again after manual scrolling.
type Target = { passage: Passage }

export function Thumbnail({ doc }: { doc: DocumentData }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let task: RenderTask | undefined
    const element = canvas.current!
    let disposed = false
    doc.pdf.getPage(1).then(page => {
      if (disposed) return
      const viewport = page.getViewport({ scale: 92 / page.getViewport({ scale: 1 }).width })
      element.width = Math.ceil(viewport.width)
      element.height = Math.min(150, Math.ceil(viewport.height))
      task = page.render({ canvas: element, viewport })
      return task.promise
    }).catch(() => { element.hidden = true })
    return () => { disposed = true; task?.cancel() }
  }, [doc])
  return <canvas ref={canvas} className="thumbnail" aria-hidden="true"/>
}

function Original({ doc, passage, zoom, target, highlight, expanded }: {
  doc: DocumentData; passage: Passage; zoom: number; target?: Target; highlight: boolean; expanded: boolean
}) {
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

  const viewport = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const pane = viewport.current
    if (status || !pane) return
    const mark = pane.querySelector('i')
    if (!mark) {
      pane.scrollTo(0, 0)
      return
    }
    // Only move the PDF, leaving the conversation and passage list in place.
    const box = pane.getBoundingClientRect()
    const region = mark.getBoundingClientRect()
    pane.scrollBy(region.left - box.left - 20, region.top - box.top - box.height * .28)
  }, [status, passage, zoom, target, expanded])

  return <div className="preview" ref={viewport} tabIndex={0} role="region" aria-label="Page preview">
    {status && <p role="status">{status}</p>}
    <div className="paper" data-highlight={highlight} hidden={!!status} style={{ width: zoom + '%' }}>
      <canvas ref={canvas} aria-label={'Original PDF page ' + passage.page}/>
      {passage.regions.map((r, i) => <i key={passage.page + "/" + passage.startOffset + "/" + i} aria-hidden="true" style={{
        left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.width * 100 + '%', height: r.height * 100 + '%'
      }} />)}
    </div>
  </div>
}

export function Reader({ doc, target, expanded, onNavigate }: {
  doc: DocumentData; target?: Target; expanded: boolean; onNavigate: () => void
}) {
  const [highlight, setHighlight] = useState(true)
  useEffect(() => { if (target) setHighlight(true) }, [target])
  const [zoom, setZoom] = useState(100)
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState(0)
  const current = target ? doc.readable.findIndex(p => p.page === target.passage.page) : index
  const page = doc.readable[current]
  const passage = target?.passage ?? page.passages[selected]
  function go(next: number, choice = 0) { onNavigate(); setSelected(choice); setIndex(next) }
  const chosen = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (chosen.current) {
      const parent = chosen.current.parentElement!
      parent.scrollTop = passage === page.passages[0] ? 0 : chosen.current.offsetTop - 12
    }
  }, [target, passage, page, expanded])
  return <section className="reader">
    <div className="tools">
      <strong title={doc.filename}><Icon name="papers" size={16}/><span>{doc.filename}</span></strong>
      <div className="bar">
        <div className="pager">
          <button disabled={!current} onClick={() => go(current - 1)} aria-label="Previous readable page"><Icon name="left"/></button>
          <select aria-label="PDF page" value={current} onChange={e => go(Number(e.target.value))}>
            {doc.readable.map((p, i) => <option key={p.page} value={i}>Page {p.page}{p.ocr && ' · OCR'}</option>)}
          </select>
          <button disabled={current === doc.readable.length - 1} onClick={() => go(current + 1)} aria-label="Next readable page"><Icon name="right"/></button>
        </div>
        <div className="pager">
          <button className="marker" aria-label="Highlight passage" title="Highlight passage"
            aria-pressed={highlight} onClick={() => setHighlight(!highlight)}><Icon name="highlight" size={17}/></button>
          <button aria-label="Zoom out" disabled={zoom === 100} onClick={() => setZoom(zoom - 25)}><Icon name="less" size={16}/></button>
          <button aria-label="Fit width" title="Fit width" onClick={() => setZoom(100)}>{zoom}%</button>
          <button aria-label="Zoom in" disabled={zoom === 250} onClick={() => setZoom(zoom + 25)}><Icon name="add" size={16}/></button>
        </div>
      </div>
    </div>
    {page.ocr && <small className="ocr-note">OCR text may contain errors. Check quotes and numbers against the scan.</small>}
    <div className="panes">
      <Original key={'preview-' + page.page} doc={doc} passage={passage}
        zoom={zoom} target={target} highlight={highlight} expanded={expanded} />
      <div className="passages" key={page.page}>
        <h2>Passages on this page <span>{page.passages.length}</span></h2>
        {page.passages.map((p, i) =>
          <button key={p.startOffset} ref={passage === p ? chosen : undefined} aria-pressed={passage === p} onClick={() => go(current, i)}>
            <small>Passage {i + 1} · Page {p.page}</small>
            <span>{p.text}</span>
          </button>)}
        {!passage.regions.length && <p className="warning">No highlight coordinates for this passage.</p>}
      </div>
    </div>
  </section>
}
