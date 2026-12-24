import type { Passage } from './passages'
import { readEvents, type Citation } from './stream'

export const fields = {
  method: 'Method', score: 'Score', metric: 'Metric', dataset: 'Dataset', split: 'Split',
  finding: 'Finding', conditions: 'Conditions', limitation: 'Limitation',
} as const
export const kinds = {
  aligned: 'Matching conditions', different: 'Different settings', incomplete: 'Missing context',
  design: 'Check the conditions', conflict: 'Possible disagreement'
}
type Row = Partial<Record<keyof typeof fields, Citation>>
type Pair = { left: number; right: number; kind: keyof typeof kinds; note: string; refs: number[] }
export type Report = { rows: Row[]; pairs: Pair[]; rejected: number }
export type Comparison = { report: Report; sources: Passage[] }
export type Location = Pick<Passage, 'documentId' | 'page' | 'startOffset'>

export function evidence({ documentId, page, startOffset, text, measures }: Passage) {
  return { documentId, page, startOffset, text, measures }
}

export function resolveSources(locations: Location[], rows: Passage[]) {
  if (!Array.isArray(locations) || locations.length > 5) throw Error('Invalid evidence list.')
  const seen = new Set<Passage>()
  return locations.map(loc => {
    const p = rows.find(row => row.documentId === loc.documentId && row.page === loc.page &&
      row.startOffset === loc.startOffset)
    if (!p || seen.has(p)) throw Error('Invalid or repeated excerpt in the selection.')
    seen.add(p)
    return p
  })
}

// Each row belongs to one document in selection order, even when names match.
export function validateReport(report: Report, scope: string[], sources: Passage[]): Report {
  if (!Array.isArray(report.rows) || report.rows.length !== scope.length ||
    !Array.isArray(report.pairs) || !Number.isInteger(report.rejected) || report.rejected < 0)
    throw Error('Invalid comparison response.')
  report.rows.forEach((row, i) => {
    for (const [key, cell] of Object.entries(row)) {
      const p = sources[cell.index]
      if (!Object.hasOwn(fields, key) || !Number.isInteger(cell.index) || p?.documentId !== scope[i] ||
        typeof cell.quote !== 'string' || !cell.quote.trim() ||
        !p.text.replace(/\s+/gu, ' ').includes(cell.quote))
        throw Error('A citation did not match its document. Please retry.')
    }
  })
  for (const { left, right, kind, note, refs } of report.pairs) {
    if (!Number.isInteger(left) || !Number.isInteger(right) || left < 0 || right >= scope.length ||
      left >= right || !Object.hasOwn(kinds, kind) || typeof note !== 'string' || !note.trim() || !Array.isArray(refs))
      throw Error('Invalid comparison pair.')
    const citations = [left, right].map(i => Object.values(report.rows[i]).map(cell => cell.index))
    const expected = new Set(citations.flat())
    if (citations.some(row => !row.length) || refs.length !== expected.size ||
      !refs.every(ref => expected.delete(ref)))
      throw Error('A comparison could not be traced to both documents.')
  }
  return { rows: report.rows, pairs: report.pairs, rejected: report.rejected }
}

export async function readComparison(response: Response, scope: string[], sources: Passage[]) {
  let omitted: number | undefined
  for await (const { type, item } of readEvents(response)) {
    if (type === 'start' && omitted === undefined && Number.isInteger(item.omitted) &&
      item.omitted >= 0 && item.omitted < sources.length) omitted = item.omitted
    else if (type === 'done' && omitted !== undefined)
      return { report: validateReport(item, scope, sources), omitted,
        fallbackModel: typeof item.fallbackModel === 'string' ? item.fallbackModel : undefined }
    else throw Error('Unexpected comparison event.')
  }
  throw Error('Comparison interrupted. Please retry.')
}
