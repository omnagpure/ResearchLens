import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon, PaperArt } from './Icons'
import { Landscape } from './Landscape'

const guides = [
  {
    title: 'Find passages', icon: 'search', hint: 'Search across papers',
    text: 'Choose the papers to include, enter a question and select Search. BM25 finds matching words without calling an AI provider. Open any result to read it in context.',
    example: 'What data did the authors use for training?',
    note: 'Semantic and Hybrid send the question and unindexed text to Gemini. Qdrant Cloud stores the vectors and document IDs.',
  },
  {
    title: 'Compare papers', icon: 'compare', hint: 'See results side by side',
    text: 'Select at least two papers and choose Compare papers. Name the models, dataset, split and metric. Build comparison puts each paper in its own column.',
    example: 'Compare SQuAD 2.0 test F1 for BERT-Large and RoBERTa.',
    note: 'Missing means the selected excerpts did not establish a value. Check the study design before interpreting a difference.',
  },
  {
    title: 'Check citations', icon: 'quote', hint: 'Jump to the source',
    text: 'Select a result or page link to open the highlighted passage. Use the page controls to read around it, or expand the viewer for a closer look.',
    example: 'Which limitations did the researchers report?',
    note: 'Ask Gemini Flash sends your question and selected excerpts for a cited answer. Use only public, non-sensitive papers.',
  },
] as const

export function Welcome({ browse, privacy, onGuide }: {
  browse: ReactNode; privacy: string; onGuide: (topic: number) => void
}) {
  return <div className="welcome">
    <div className="intro">
      <Landscape/>
      <h1>Your papers, <em>in focus.</em></h1>
      <p>Ask questions, compare findings and trace answers to the original page.</p>
      <section className="drop">
        <PaperArt/>
        <h2>Drop your PDFs here</h2>
        <p>Text PDFs and printed English scans · Automatic OCR</p>
        {browse}
        <small>Up to 5 PDFs · 10 MiB and 100 pages each<br/>30 MiB and 250 pages total</small>
      </section>
      <div className="features" role="group" aria-label="Quick guides">
        {guides.map(({ title, icon, hint }, i) => <button key={title} aria-haspopup="dialog"
          onClick={() => onGuide(i)}>
          <span className="symbol"><Icon name={icon} size={21}/></span>
          <strong>{title}</strong><small>{hint}</small>
          <Icon name="right" size={15}/>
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
