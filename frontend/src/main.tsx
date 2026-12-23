import { Search } from './Search'
import { Button } from '@/components/ui/button'
import { createRoot } from 'react-dom/client'
import { cleanupCloud, dropDocuments, savedFiles, type Saved } from "./library"
import { useEffect, useMemo, useRef, useState } from 'react'
import { GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { ingest, type Entry } from './ingest.ts'
import { Reader } from './Reader.tsx'
import type { Passage } from './passages.ts'
import './style.css'

GlobalWorkerOptions.workerSrc = workerUrl

function UploadIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" />
  </svg>
}

function Status({ item }: { item: Entry }) {
  if (item.error) return <span className="warning">{item.error}</span>
  if (item.result) {
    const { pages, readable, warnings } = item.result
    return <>
      <span>{readable.length} of {pages} pages · {readable.reduce((sum, p) => sum + p.passages.length, 0)} passages</span>
      {!!warnings.length && <details className="warning">
        <summary>{warnings.length} warnings</summary>
        {warnings.map(w => <p key={w}>{w}</p>)}
      </details>}
    </>
  }
  return <span>{item.total ? 'Extracting ' + item.total + ' pages' : 'Waiting to read…'}
    <progress max={item.total || 1} value={undefined} aria-label={item.filename} />
  </span>
}

function App() {
  const [items, setItems] = useState<Entry[]>([])
  const [active, setActive] = useState('')
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const batch = useRef<AbortController | null>(null)
  const ready = useMemo(() => items.flatMap(item => item.result ? [item.result] : []), [items])
  const [excluded, setExcluded] = useState(new Set<string>())
  const [target, setTarget] = useState<Passage>()
  const reader = useRef<HTMLDivElement>(null)
  function open(passage: Passage) {
    setActive(passage.documentId)
    setTarget(passage)
    requestAnimationFrame(() => reader.current?.scrollIntoView({ block: 'start' }))
  }
  const selected = ready.find(d => d.documentId === active) ?? ready[0]
  const bytes = ready.reduce((sum, d) => sum + d.bytes, 0)
  const pages = ready.reduce((sum, d) => sum + d.pages, 0)

  const [notice, setNotice] = useState('')
  const [restoring, setRestoring] = useState(true)
  useEffect(() => {
    void cleanup()
    savedFiles().then(saved => add(saved.map(row => row.file), saved))
      .catch(() => setNotice('Browser storage unavailable.'))
      .finally(() => setRestoring(false))
  }, [])

  async function add(files: File[], stored: Saved[] = []) {
    if (!files.length || batch.current) return
    const controller = new AbortController()
    batch.current = controller
    setBusy(true)
    try {
      await ingest(files, ready, entry => {
        setItems(old => old.some(e => e.documentId === entry.documentId)
          ? old.map(e => e.documentId === entry.documentId ? entry : e)
          : [...old, entry])
      }, controller.signal, stored)
    } finally {
      if (controller.signal.aborted) setItems(old => old.filter(e => e.result || e.error))
      batch.current = null
      setBusy(false)
    }
  }

  const [cleanupFailed, setCleanupFailed] = useState(false)
  async function cleanup() {
    try { await cleanupCloud(); setCleanupFailed(false) }
    catch { setCleanupFailed(true) }
  }
  async function remove(id?: string) {
    setNotice('')
    const ids = id ? [id] : items.map(row => row.documentId)
    try {
      await dropDocuments(ids, id)
    } catch {
      setNotice('Could not confirm deletion. Check cloud and browser storage, then retry.')
      return
    }
    void cleanup()
    for (const doc of ready) {
      if (!id || doc.documentId === id) void doc.close().catch(() => {})
    }
    setItems(old => id ? old.filter(item => item.documentId !== id) : [])
    setExcluded(old => new Set(id ? [...old].filter(key => key !== id) : []))
    if (!id || target?.documentId === id) setTarget(undefined)
    if (!id || active === id) setActive('')
  }

  if (restoring) return <p role="status" className="p-6">Restoring your library...</p>
  const browse = <Button className="primary" disabled={busy} onClick={() => input.current?.click()}>
    <UploadIcon /> {items.length ? 'Add PDFs' : 'Choose PDFs'}
  </Button>
  return <>
    <header><div className="wrap bar">
      <div className="brand">
        <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect width="32" height="32" rx="9" fill="#12584f" />
          <circle cx="14" cy="14" r="8" stroke="#fff" strokeWidth="2" />
          <path d="m20 20 6 6M10 12h8m-8 4h5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </svg> ResearchLens
      </div>
      <span className="local">Document reader</span>
    </div></header>
    <main className={'wrap' + (dragging ? ' dragging' : '')}
      onDragOver={e => { e.preventDefault(); if (!busy) setDragging(true) }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={e => { e.preventDefault(); setDragging(false); void add([...e.dataTransfer.files]) }}>
      <input hidden ref={input} type="file" multiple accept=".pdf,application/pdf" aria-label="PDF files"
        disabled={busy} onChange={e => { void add(Array.from(e.target.files ?? [])); e.target.value = '' }} />
      <div className="bar heading">
        <div>
          <h1>Document library</h1>
          <p>Adding PDFs sends them to FastAPI for extraction. Originals and text are saved in this browser.</p>
        </div>
        {items.length > 0 && (busy
          ? <button onClick={() => batch.current?.abort()}>Cancel pending files</button>
          : browse)}
      </div>
      {cleanupFailed && <p role="alert">Cloud deletion pending. <button onClick={cleanup}>Retry deletion</button></p>}
      {notice && <p role="alert">{notice}</p>}
      {!items.length ? <section className="drop">
        <svg width="106" height="92" viewBox="0 0 106 92" fill="none" aria-hidden="true">
          <g stroke="#20685c" strokeWidth="1.7" strokeLinejoin="round">
            <rect x="15" y="16" width="51" height="64" rx="5" transform="rotate(-13 40 48)" fill="#d1e9df"/>
            <path d="M43 9h31l15 15v52a5 5 0 0 1-5 5H43a5 5 0 0 1-5-5V14a5 5 0 0 1 5-5Z" fill="white"/>
            <path d="M74 9v15h15M49 34h29m-29 9h29m-29 9h21m-21 9h25"/>
          </g>
          <path d="M48 49h25v7H48z" fill="#efbd54" opacity=".6"/>
        </svg>
        <h2>Drop your PDFs here</h2>
        <p>Choose up to five text-based papers to read together.</p>
        {browse}
        <small>10 MiB and 100 pages per file · 30 MiB and 250 pages total</small>
      </section> : <div className="workspace">
        <aside>
          <div className="bar">
            <strong>Files ({ready.length}/5)</strong>
            <button className="link" disabled={busy} onClick={() => remove()}>Clear all</button>
          </div>
          <p className="usage">{(bytes / 1048576).toFixed(1)} / 30 MiB · {pages} / 250 pages</p>
          <ul aria-live="polite">
            {items.map(item => <li key={item.documentId} className={selected?.documentId === item.documentId ? 'current' : ''}>
              <div className="file">
                {item.result && <input type="checkbox" aria-label={'Include ' + item.filename + ' in search'}
                  checked={!excluded.has(item.documentId)} onChange={() => setExcluded(old => {
                    const next = new Set(old)
                    if (next.has(item.documentId)) next.delete(item.documentId)
                    else next.add(item.documentId)
                    return next
                  })}/>}
                <button className="filename" disabled={!item.result} aria-pressed={selected?.documentId === item.documentId}
                  onClick={() => { setTarget(undefined); setActive(item.documentId) }}>
                  {item.result && (ready.indexOf(item.result) + 1) + '. '}{item.filename}</button>
                <button className="remove" disabled={busy} aria-label={'Remove ' + item.filename}
                  onClick={() => remove(item.documentId)}>×</button>
              </div>
              <Status item={item}/>
            </li>)}
          </ul>
        </aside>
        {selected ? <div className="content">
          <Search key={JSON.stringify([ready.map(d => d.documentId), [...excluded]])}
            docs={ready} excluded={excluded} open={open} />
          <div ref={reader}>
            <Reader key={selected.documentId} doc={selected} target={target} onNavigate={() => setTarget(undefined)} />
          </div>
        </div> :
          <section className="placeholder">{busy ? 'Reading your files…' : 'Add a readable PDF to inspect its passages.'}</section>}
      </div>}
      <footer>Use Clear all to remove saved PDFs from this browser.</footer>
    </main>
  </>
}
createRoot(document.getElementById('root')!).render(<App />)
