import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { Page, Passage, Extraction } from './passages'
import { api, checked } from './api'
import { save, type Saved } from './library'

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
  readable: Page<Passage>[]
  warnings: string[]
  close: () => Promise<void>
}
export type Entry = {
  documentId: string
  filename: string
  ocr?: boolean
  done: number
  total: number
  error?: string
  result?: DocumentData
}

class FileProblem extends Error {}
const encrypted = 'Encrypted PDF. Unlock it and export an unencrypted copy before uploading.'
const streamType = 'application/x-ndjson'

// Progress lines precede one final extraction. Keep the large result in pieces
// until its newline arrives, including when the network splits a UTF-8 character.
async function readExtraction(response: Response, total: number,
  progress: (done: number, ocr: boolean) => void): Promise<Extraction> {
  if (!response.headers.get('content-type')?.startsWith(streamType)) return response.json()
  if (!response.body) throw new FileProblem('Empty extraction response.')
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  const parts: string[] = []
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) throw new FileProblem('Extraction interrupted. Try uploading the file again.')
      const lines = value.split('\n')
      for (const line of lines.slice(0, -1)) {
        parts.push(line)
        const item = JSON.parse(parts.join(''))
        parts.length = 0
        if (item.error) throw new FileProblem(item.error)
        if (item.result) return item.result
        if (!Number.isInteger(item.page) || item.page < 1 || item.page > total || item.pages !== total)
          throw new FileProblem('Invalid page progress from the extraction service.')
        progress(item.page - 1, item.ocr === true)
      }
      parts.push(lines.at(-1)!)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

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

async function openFile(file: File, entry: Entry, current: Usage[], publish: (entry: Entry) => void,
                        signal: AbortSignal, stored?: Saved): Promise<DocumentData> {
  validateFile(file, current)
  const data = new Uint8Array(await file.arrayBuffer())
  signal.throwIfAborted()
  if (!new TextDecoder().decode(data.subarray(0, 1024)).includes('%PDF-'))
    throw new FileProblem('The file contents do not look like a PDF.')

  const { getDocument, PasswordException, GlobalWorkerOptions } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  signal.throwIfAborted()
  if (typeof window !== 'undefined') GlobalWorkerOptions.workerSrc = workerUrl
  const task = getDocument({ data, verbosity: 0 })
  const close = () => task.destroy()
  const cancel = () => { void close().catch(() => {}) }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const pdf = await task.promise
    validatePages(pdf.numPages, current)
    const { info } = await pdf.getMetadata()
    if ((info as { EncryptFilterName?: string })?.EncryptFilterName) throw new FileProblem(encrypted)
    publish({ ...entry, total: pdf.numPages })
    let extraction: Extraction
    if (stored) extraction = stored.extraction
    else {
      try {
        const response = await checked(await fetch(api('extract'), {
          method: 'POST', headers: { 'Content-Type': 'application/pdf', Accept: streamType }, body: file, signal
        }))
        extraction = await readExtraction(response, pdf.numPages, (done, ocr) =>
          publish({ ...entry, done, total: pdf.numPages, ocr }))
      } catch (error) {
        throw new FileProblem(error instanceof TypeError ? 'Start the FastAPI service to extract PDFs.' :
          (error as Error).message)
      }
    }
    signal.throwIfAborted()
    if (extraction.pages !== pdf.numPages) throw new FileProblem('Page count mismatch. Re-export the PDF.')
    if (current.reduce((n, doc) => n + doc.characters, extraction.characters) > limits.characters)
      throw new FileProblem('This file would exceed 1,000,000 extracted characters.')
    const { documentId, filename } = entry
    const readable = extraction.readable.map(page => ({
      ...page, passages: page.passages.map(p => ({ ...p, documentId, filename, ocr: page.ocr }))
    }))
    const warnings = [...extraction.warnings]
    if (!stored) {
      try { await save({ id: documentId, file, extraction, added: Date.now() }) }
      catch { warnings.push('Browser storage unavailable. This PDF is open for this session only.') }
    }
    return { ...extraction, readable, warnings, pdf, close, bytes: file.size, pages: pdf.numPages,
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
                             signal: AbortSignal = new AbortController().signal, stored: Saved[] = []) {
  const current = [...existing]
  const queue = files.map((file, i) => ({
    documentId: stored[i]?.id ?? crypto.randomUUID(), filename: file.name, done: 0, total: 0
  }))
  queue.forEach(publish)
  for (const [index, entry] of queue.entries()) {
    if (signal.aborted) break
    try {
      const result = await openFile(files[index], entry, current, publish, signal, stored[index])
      // A completed IndexedDB write is retained even if the next file is cancelled.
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
