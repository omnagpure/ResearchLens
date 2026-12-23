import type { PageViewport } from 'pdfjs-dist'
import type { TextContent, TextItem, TextStyle } from 'pdfjs-dist/types/src/display/api'

export type Region = { x: number; y: number; width: number; height: number }
export type Source = { documentId: string; filename: string; page: number }
export type Passage = Source & {
  startOffset: number
  endOffset: number
  text: string
  regions: Region[]
}
type Run = { start: number; end: number; item: TextItem; style?: TextStyle }

// Project each run onto the rotated, cropped page. Fractions handle a passage
// boundary within a single PDF.js item (approximate for proportional fonts).
function project(run: Run, from: number, to: number, view: PageViewport): Region | null {
  const { item, style, start, end } = run
  const [a, b, c, d, x, y] = item.transform
  const vertical = style?.vertical
  const angle = Math.atan2(b, a) - (vertical ? Math.PI / 2 : 0)
  const ux = Math.cos(angle), uy = Math.sin(angle)
  const size = Math.hypot(c, d) || Math.hypot(a, b)
  const length = vertical ? item.height : item.width
  const first = (Math.max(start, from) - start) / (end - start)
  const last = (Math.min(end, to) - start) / (end - start)
  const edges = item.dir === 'rtl' ? [1 - last, 1 - first] : [first, last]
  const low = Number.isFinite(style?.descent) ? style!.descent : -0.2
  const high = Number.isFinite(style?.ascent) ? style!.ascent : 0.8
  const points = edges.flatMap(t => [low, high].map(h =>
    view.convertToViewportPoint(x + ux * length * t - uy * size * h,
                                y + uy * length * t + ux * size * h)))
  const xs = points.map(p => p[0] / view.width)
  const ys = points.map(p => p[1] / view.height)
  const left = Math.max(0, Math.min(...xs)), top = Math.max(0, Math.min(...ys))
  const width = Math.min(1, Math.max(...xs)) - left
  const height = Math.min(1, Math.max(...ys)) - top
  return width > 0 && height > 0 ? { x: left, y: top, width, height } : null
}

export const passageLimit = 900

function boundary(text: string, start: number) {
  const stop = start + passageLimit
  if (stop >= text.length) return text.length
  // Prefer full sentences, then a line or word break in the latter half.
  const tail = text.slice(start + passageLimit / 2, stop)
  for (const pattern of [/[.!?]\s/g, /\n/g, /\s/g]) {
    const match = [...tail.matchAll(pattern)].at(-1)
    if (match) return stop - tail.length + match.index! + match[0].length
  }
  return /[\uD800-\uDBFF]/.test(text[stop - 1]) ? stop - 1 : stop
}

export function splitPage(source: Source, content: TextContent, view: PageViewport) {
  const runs: Run[] = []
  let text = ''
  for (const item of content.items) {
    if (!('str' in item)) continue
    const start = text.length
    text += item.str
    if (item.str.trim()) runs.push({ start, end: text.length, item, style: content.styles[item.fontName] })
    if (item.hasEOL) text += '\n'
  }

  const passages: Passage[] = []
  let cursor = 0, run = 0
  while (cursor < text.length) {
    if (/\s/.test(text[cursor])) { cursor++; continue }
    const end = boundary(text, cursor)
    const excerpt = text.slice(cursor, end).trimEnd()
    const endOffset = cursor + excerpt.length
    while (run < runs.length && runs[run].end <= cursor) run++
    const regions: Region[] = []
    for (let i = run; i < runs.length && runs[i].start < endOffset; i++) {
      const rect = project(runs[i], cursor, endOffset, view)
      if (rect) regions.push(rect)
    }
    passages.push({ ...source, startOffset: cursor, endOffset, text: excerpt, regions })
    cursor = end
  }
  return { page: source.page, text, passages }
}
