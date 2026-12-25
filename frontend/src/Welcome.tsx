import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icons'
import { Folder } from './Folder'

const guides = [
  {
    title: 'Find passages', icon: 'search', hint: 'Locate a clause in a contract',
    text: 'Choose Find passages and enter a question or phrase. Keyword search (BM25) finds the words you type. Select a result to read the original page.',
    example: 'When does the contract expire?',
    note: 'Semantic and Hybrid send the question and unindexed text to Gemini. Qdrant Cloud stores vectors and document IDs. Use public, non-sensitive documents only.',
  },
  {
    title: 'Compare documents', icon: 'compare', hint: 'Check two versions side by side',
    text: 'Select two or more PDFs, choose Compare and enter a topic they share. Check the excerpts in each column and follow the page links for context.',
    example: 'Compare the cancellation fees.',
    note: 'A missing match means the search did not find that detail. Try a term used in the documents.',
  },
  {
    title: 'Check citations', icon: 'quote', hint: 'Trace an answer to its source',
    text: 'In Ask mode, enter a question and press Enter for an answer with page links. Select a citation to see the passage in the original PDF.',
    example: 'What does the warranty cover?',
    note: 'Gemini receives your question and selected excerpts. Use public, non-sensitive documents only.',
  },
] as const

export function Welcome({ browse, privacy, onGuide }: {
  browse: ReactNode; privacy: string; onGuide: (topic: number) => void
}) {
  return <div className="welcome">
    <div className="intro">
      <section className="intro-content">
        <h1>Find answers in<br/>your documents.</h1>
        <p>Search across PDFs, compare details and open the original page behind each answer.</p>
        <div className="drop">
          {browse}
          <span>or drop PDFs here</span>
        </div>
        <div className="limits">
          <small>Up to 5 PDFs · 10 MiB and 100 pages each</small>
          <small>30 MiB and 250 pages total · OCR for English scans</small>
        </div>
      </section>
      <div className="document-art" aria-hidden="true"><Folder/></div>
      <div className="features" role="group" aria-label="Quick guides">
        {guides.map(({ title, icon, hint }, i) => <button key={title} aria-haspopup="dialog"
          onClick={() => onGuide(i)}>
          <span className="symbol"><Icon name={icon} size={21}/></span>
          <strong>{title}</strong><small>{hint}</small>
          <Icon name="external" size={16}/>
        </button>)}
      </div>
      <small className="privacy"><Icon name="laptop" size={16}/>{privacy}</small>
    </div>
  </div>
}

export function Guide({ start, onClose }: { start: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [topic, setTopic] = useState(start)
  const guide = guides[topic]
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className="guide" aria-labelledby="guide-title" onClose={onClose}>
    <div className="bar">
      <div className="row"><Icon name="book"/>Quick guide · {topic + 1} of 3</div>
      <button className="icon" aria-label="Close guide" onClick={() => dialog.current?.close()}><Icon name="close"/></button>
    </div>
    <h2 id="guide-title">{guide.title}</h2>
    <p>{guide.text}</p>
    <blockquote>“{guide.example}”</blockquote>
    <p>{guide.note}</p>
    <div className="bar">
      <button className="link" disabled={!topic} onClick={() => setTopic(topic - 1)}><Icon name="left"/>Back</button>
      {topic < guides.length - 1
        ? <button className="primary" onClick={() => setTopic(topic + 1)}>Next<Icon name="forward"/></button>
        : <button className="primary" onClick={() => dialog.current?.close()}>Done<Icon name="check"/></button>}
    </div>
  </dialog>
}
