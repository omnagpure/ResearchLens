import { Icon, Logo } from './Icons'
import { Guide, Welcome } from './Welcome'
import { Search } from './Search'
import { Button } from '@/components/ui/button'
import { privatePreview, unlock } from './api'
import { createRoot } from 'react-dom/client'
import { cleanupCloud, dropDocuments, savedFiles, type Saved } from './library'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ingest, type Entry } from './ingest.ts'
import { Reader, Thumbnail } from './Reader.tsx'
import type { Passage } from './passages.ts'
import './style.css'

function Status({ item }: { item: Entry }) {
  if (item.error) return <span className="warning">{item.error}</span>
  if (item.result) {
    const { pages, readable, warnings } = item.result
    const scans = readable.filter(page => page.ocr).length
    const count = readable.reduce((sum, p) => sum + p.passages.length, 0)
    return <>
      <span>{readable.length < pages && readable.length + ' of '}{pages} {pages === 1 ? 'page' : 'pages'} · {count} {count === 1 ? 'passage' : 'passages'}</span>
      {scans > 0 && <span className="ocr-note">OCR · {scans} {scans === 1 ? 'page' : 'pages'} · Check numbers against the scan.</span>}
      {!!warnings.length && <details className="warning">
        <summary>{warnings.length} warnings</summary>
        {warnings.map(w => <p key={w}>{w}</p>)}
      </details>}
    </>
  }
  return <span>{item.total
    ? (item.ocr ? 'Reading scan with OCR' : 'Reading PDF') + ' · Page ' + (item.done + 1) + ' of ' + item.total
    : 'Waiting to read…'}
    <progress max={item.total || 1} value={item.total ? item.done : undefined} aria-label={item.filename} />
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
  const [target, setTarget] = useState<{ passage: Passage }>()
  const [view, setView] = useState<'library' | 'chat' | 'reader'>('chat')
  const [library, setLibrary] = useState(true)
  // Delay PDF rendering until the first open, then preserve the page and zoom while hidden.
  const [evidence, setEvidence] = useState<boolean>()
  const [reading, setReading] = useState(false)
  const reader = useRef<HTMLDivElement>(null)
  const help = useRef<HTMLDialogElement>(null)
  const [guide, setGuide] = useState<number | null>(null)
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  useEffect(() => {
    const theme = dark ? 'dark' : 'light'
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('researchlens-theme-v2', theme) } catch { /* session only */ }
  }, [dark])

  function open(passage: Passage) {
    setActive(passage.documentId)
    setTarget({ passage })
    showReader()
  }
  function showReader() {
    setEvidence(true)
    setView('reader')
    requestAnimationFrame(() => reader.current?.focus({ preventScroll: true }))
  }
  function focusSearch() {
    setReading(false)
    setView('chat')
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.composer input')?.focus())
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
    if (!stored.length) {
      setReading(false)
      setView('library')
      setLibrary(true)
    }
    const controller = new AbortController()
    batch.current = controller
    setBusy(true)
    try {
      const loaded = await ingest(files, ready, entry => {
        setItems(old => old.some(e => e.documentId === entry.documentId)
          ? old.map(e => e.documentId === entry.documentId ? entry : e)
          : [...old, entry])
      }, controller.signal, stored)
      if (!stored.length && !ready.length && loaded.length === files.length) {
        setView(current => current === 'library' ? 'chat' : current)
      }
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
    if (!id || target?.passage.documentId === id) setTarget(undefined)
    if (!id || active === id) setActive('')
    if (!id || items.length === 1) {
      setEvidence(undefined)
      setLibrary(true)
      setReading(false)
      setView('chat')
    }
  }

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (guide !== null || help.current?.open || e.ctrlKey || e.metaKey || e.altKey || e.isComposing ||
          (e.target instanceof HTMLElement && e.target.matches('input, textarea, select, [contenteditable]'))) return
      if (e.key === '?') help.current?.showModal()
      else if (e.key === '/' && selected) focusSearch()
      else if (e.key === 'Escape' && (reading || view === 'reader')) focusSearch()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [selected, view, reading, guide])

  const browse = <Button disabled={busy} onClick={() => input.current?.click()}>
    <Icon name={items.length ? 'add' : 'upload'}/> {items.length ? 'Add PDFs' : 'Choose PDFs'}
  </Button>
  const themeLabel = 'Use ' + (dark ? 'light' : 'dark') + ' theme'
  const expandLabel = reading ? 'Exit full reader' : 'Expand reader'
  const privacy = 'The server extracts text from your PDFs. Files and text are saved in this browser.'
  return <>
    <header className="bar">
      <div className="identity">
        <div className="brand"><Logo/>ResearchLens</div>
        {items.length > 0 && <span className="location">{reading ? 'Reader' : ready.length + (ready.length === 1 ? ' document' : ' documents')}</span>}
      </div>
      <nav aria-label="Tools" className="utilities">
        <button aria-label="Quick guide" title="Quick guide" aria-haspopup="dialog" onClick={() => setGuide(0)}>
          <Icon name="book" size={17}/><span>Guide</span>
        </button>
        <button onClick={() => help.current?.showModal()} title="Keyboard shortcuts" aria-label="Keyboard shortcuts" aria-haspopup="dialog">
          <Icon name="keyboard" size={18}/><span>Shortcuts</span>
        </button>
        <button className="theme" title={themeLabel} aria-label={themeLabel} onClick={() => setDark(!dark)}>
          <Icon name={dark ? 'sun' : 'moon'} size={18}/>
        </button>
      </nav>
    </header>
    {guide !== null && <Guide start={guide} onClose={() => setGuide(null)}/>}

    <dialog ref={help} aria-label="Keyboard shortcuts">
      <div className="bar"><h2>Keyboard shortcuts</h2>
        <button className="icon" aria-label="Close shortcuts" onClick={() => help.current?.close()}><Icon name="close"/></button>
      </div>
      <p className="bar">Focus the question box <kbd>/</kbd></p>
      <p className="bar">Show shortcuts <kbd>?</kbd></p>
      <p className="bar">Submit a question <kbd>Enter</kbd></p>
      <p className="bar">Leave the reader or close this dialog <kbd>Esc</kbd></p>
      <p className="bar">Move between controls <kbd>Tab</kbd></p>
    </dialog>
    <main className={dragging ? 'dragging' : ''}
      onDragOver={e => { e.preventDefault(); if (!busy && !restoring) setDragging(true) }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={e => { e.preventDefault(); setDragging(false); if (!restoring) void add([...e.dataTransfer.files]) }}>
      <input hidden ref={input} type="file" multiple accept=".pdf,application/pdf" aria-label="PDF files"
        disabled={busy || restoring} onChange={e => { void add(Array.from(e.target.files ?? [])); e.target.value = '' }} />
      {cleanupFailed && <p role="alert">Cloud deletion pending. <button className="link" onClick={cleanup}>Retry deletion</button></p>}
      {notice && <p role="alert">{notice}</p>}
      {restoring ? <p className="placeholder" role="status">Restoring your library…</p> :
        !items.length ? <Welcome browse={browse} privacy={privacy} onGuide={setGuide}/> : <>
          <nav className="mobile" aria-label="Document views">
            <button aria-pressed={view === 'library' || !selected} onClick={() => setView('library')}><Icon name="library"/>Files ({ready.length})</button>
            <button aria-pressed={view === 'chat' && !!selected} disabled={!selected} onClick={() => setView('chat')}><Icon name="search"/>Find</button>
            <button aria-pressed={view === 'reader' && !!selected} disabled={!selected} onClick={showReader}><Icon name="book"/>Reader</button>
          </nav>
          <div className="workspace" data-reading={reading} data-view={selected ? view : 'library'}>
            <aside className={library || !selected ? '' : 'collapsed'} aria-label="Document library">
              <div className="bar heading">
                <h2><Icon name="library"/>Documents</h2>
                {selected && <button className="desktop icon" title="Collapse library" aria-label="Collapse library" onClick={() => { setLibrary(false); focusSearch() }}><Icon name="panel"/></button>}
              </div>
              <div className="libraryBody">
                {busy ? <button className="outline" onClick={() => batch.current?.abort()}>Cancel pending files</button> : browse}
                <div className="bar usage">
                  <strong>Files ({ready.length}/5)</strong>
                  <button className="link" disabled={busy} onClick={() => remove()}>Clear all</button>
                </div>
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
                      <button className="filename" title={item.filename} disabled={!item.result} aria-pressed={!!evidence && selected?.documentId === item.documentId}
                        onClick={() => {
                          if (active !== item.documentId) setTarget(undefined)
                          setActive(item.documentId)
                          showReader()
                        }}>
                        {item.result && <Thumbnail doc={item.result}/>}
                        <span><small>{item.result && 'PDF ' + (ready.indexOf(item.result) + 1)}</small>{item.filename}</span>
                      </button>
                      <button className="icon" disabled={busy} aria-label={'Remove ' + item.filename}
                        onClick={() => remove(item.documentId)}><Icon name="close" size={16}/></button>
                    </div>
                    <Status item={item}/>
                  </li>)}
                </ul>
                <small>Search includes checked files. Changing your selection clears recent questions.</small>
              </div>
              <footer>
                <div className="bar">{(bytes / 1048576).toFixed(1)} / 30 MiB <span>{pages} / 250 pages</span></div>
                <meter aria-label="Library storage" value={bytes} max={30 * 1048576}/>
                <p>{privacy}</p>
              </footer>
            </aside>
            {selected ? <>
              <div className="conversation">
                <div className="bar heading">
                  <div className="row">
                    {!library && <button className="desktop icon" title="Show library" aria-label="Show library" onClick={() => {
                      setLibrary(true)
                      requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('aside .heading button')?.focus())
                    }}><Icon name="panel"/></button>}
                    <h2><Icon name="search"/>Search &amp; compare</h2>
                  </div>
                  {!evidence && <button className="desktop link" onClick={showReader}><Icon name="book"/>Open reader</button>}
                </div>
                <Search key={JSON.stringify([ready.map(d => d.documentId), [...excluded]])}
                  docs={ready} excluded={excluded} open={open} />
              </div>
              <div ref={reader} className={'evidence' + (evidence ? '' : ' collapsed')} tabIndex={-1} role="region" aria-label="PDF reader">
                <div className="bar heading">
                  <h2><Icon name="book"/>Reader</h2>
                  <div className="row">
                    <button className="desktop icon" title={expandLabel} aria-label={expandLabel} aria-pressed={reading}
                      onClick={() => setReading(!reading)}><Icon name={reading ? 'shrink' : 'expand'}/></button>
                    <button className="desktop icon" title="Close reader" aria-label="Close reader" onClick={() => { setEvidence(false); focusSearch() }}><Icon name="close"/></button>
                  </div>
                </div>
                {evidence !== undefined && <Reader key={selected.documentId} doc={selected} expanded={reading} target={target} onNavigate={() => setTarget(undefined)} />}
              </div>
            </> : <section className="placeholder desktop">{busy ? 'Reading your files…' : 'Add a readable PDF to inspect its passages.'}</section>}
          </div>
        </>}
    </main>
  </>
}

function Preview() {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  if (open) return <App />
  return <main className="access">
    <form onSubmit={async event => {
      event.preventDefault()
      if (pending) return
      const code = event.currentTarget.querySelector('input')!.value.trim()
      setPending(true)
      setError('')
      try {
        await unlock(code)
        setOpen(true)
      } catch (e) {
        setError(e instanceof Error && !(e instanceof TypeError) ? e.message :
          'Cannot reach the preview server. Please try again.')
      } finally { setPending(false) }
    }}>
      <div className="brand"><Logo/>ResearchLens</div>
      <h1>Private preview</h1>
      <label htmlFor="access">Access code</label>
      <input id="access" type="password" autoComplete="off" required maxLength={128} disabled={pending}/>
      <Button disabled={pending}>{pending ? 'Connecting…' : 'Open workspace'}<Icon name="forward"/></Button>
      {error && <p role="alert" className="warning">{error}</p>}
      <p role="status">{pending ? 'The server may take a minute to wake up.' :
        'Your code stays in this tab until you reload. Use public PDFs only.'}</p>
    </form>
  </main>
}

createRoot(document.getElementById('root')!).render(privatePreview ? <Preview /> : <App />)
