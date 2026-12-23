import { getDocument, PasswordException, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { splitPage } from './passages.ts'

const MiB = 1024 * 1024
export const limits = {
  files: 5, fileBytes: 10 * MiB, totalBytes: 30 * MiB,
  filePages: 100, totalPages: 250, characters: 1_000_000
}

type Usage = { bytes: number; pages: number; characters: number }
export type DocumentData = Usage & {
  documentId: string
  filename: string
  pdf: PDFDocumentProxy
  readable: ReturnType<typeof splitPage>[]
  warnings: string[]
  close: () => Promise<void>
}
export type Entry = {
  documentId: string
  filename: string
  done: number
  total: number
  error?: string
  result?: DocumentData
}

class FileProblem extends Error {}
const encrypted = 'Encrypted PDF. Unlock it and export an unencrypted copy before uploading.'
const noText = 'No selectable text. If this is a scan, run OCR and upload a searchable PDF.'
const textLimit = 'This file would exceed 1,000,000 extracted characters. Remove a document or split this PDF.'

export function validateFile(file: File, current: Usage[]) {
  if (!/\.pdf$/i.test(file.name)) throw new FileProblem('Choose a file with the .pdf extension.')
  if (!file.size) throw new FileProblem('This PDF is empty.')
  if (file.size > limits.fileBytes) throw new FileProblem('This PDF exceeds 10 MiB.')
  if (current.length >= limits.files) throw new FileProblem('Five PDFs are already open. Remove one to add another.')
  if (current.reduce((sum, doc) => sum + doc.bytes, file.size) > limits.totalBytes)
    throw new FileProblem('Adding this PDF would exceed 30 MiB.')
}

export function validatePages(total: number, current: Usage[]) {
  if (!Number.isInteger(total) || total < 1) throw new FileProblem('No pages found in this PDF.')
  if (total > limits.filePages) throw new FileProblem('This PDF exceeds 100 pages. Split it first.')
  if (current.reduce((sum, doc) => sum + doc.pages, total) > limits.totalPages)
    throw new FileProblem('Adding this PDF would exceed 250 pages.')
}

export async function readPages(pdf: PDFDocumentProxy, entry: Entry, remaining: number,
                                progress: (done: number) => void, signal: AbortSignal) {
  const readable: DocumentData['readable'] = []
  const warnings: string[] = []
  let characters = 0
  let empty = 0
  for (let page = 1; page <= pdf.numPages; page++) {
    signal.throwIfAborted()
    try {
      const original = await pdf.getPage(page)
      try {
        const content = await original.getTextContent()
        const size = content.items.reduce((n, item) =>
          n + ('str' in item ? item.str.length + Number(item.hasEOL) : 0), 0)
        if (characters + size > remaining) throw new FileProblem(textLimit)
        const source = { documentId: entry.documentId, filename: entry.filename, page }
        const result = splitPage(source, content, original.getViewport({ scale: 1 }))
        characters += result.text.length
        if (result.passages.length) readable.push(result)
        else {
          empty++
          warnings.push('Page ' + page + ' has no text. Scanned pages need OCR.')
        }
      } finally {
        original.cleanup()
      }
    } catch (error) {
      if (error instanceof FileProblem) throw error
      signal.throwIfAborted()
      warnings.push('Page ' + page + ' could not be read and was skipped.')
    }
    progress(page)
  }
  signal.throwIfAborted()
  if (!readable.length) throw new FileProblem(empty ? noText : 'Could not read any pages. Try exporting a new PDF.')
  return { readable, warnings, characters }
}

async function openFile(file: File, entry: Entry, current: Usage[], publish: (entry: Entry) => void,
                        signal: AbortSignal): Promise<DocumentData> {
  validateFile(file, current)
  const data = new Uint8Array(await file.arrayBuffer())
  signal.throwIfAborted()
  if (!new TextDecoder().decode(data.subarray(0, 1024)).includes('%PDF-'))
    throw new FileProblem('The file contents do not look like a PDF.')

  const task = getDocument({ data, verbosity: 0 })
  const close = () => task.destroy()
  const cancel = () => { void close().catch(() => {}) }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const pdf = await task.promise
    validatePages(pdf.numPages, current)
    const { info } = await pdf.getMetadata()
    if ((info as { EncryptFilterName?: string })?.EncryptFilterName) throw new FileProblem(encrypted)
    const remaining = current.reduce((n, doc) => n - doc.characters, limits.characters)
    const update = (done: number) => publish({ ...entry, done, total: pdf.numPages })
    update(0)
    const result = await readPages(pdf, entry, remaining, update, signal)
    return { ...result, pdf, close, bytes: file.size, pages: pdf.numPages,
      documentId: entry.documentId, filename: file.name }
  } catch (error) {
    if (!signal.aborted) await close().catch(() => {})
    if (error instanceof PasswordException) throw new FileProblem(encrypted)
    throw error
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

// Process the selection in order so two large files cannot reserve the same space.
// Only successful documents consume the session budget.
export async function ingest(files: File[], existing: DocumentData[], publish: (entry: Entry) => void,
                             signal: AbortSignal = new AbortController().signal) {
  const current = [...existing]
  const queue = files.map(file => ({
    documentId: crypto.randomUUID(), filename: file.name, done: 0, total: 0
  }))
  queue.forEach(publish)
  for (const [index, entry] of queue.entries()) {
    if (signal.aborted) break
    try {
      const result = await openFile(files[index], entry, current, publish, signal)
      if (signal.aborted) { await result.close(); break }
      current.push(result)
      publish({ ...entry, done: result.pages, total: result.pages, result })
    } catch (error) {
      if (signal.aborted) break
      publish({ ...entry, error: error instanceof FileProblem ? error.message :
        'Unable to open the PDF. It may be damaged. Try a fresh copy.' })
    }
  }
  return current
}
