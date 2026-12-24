export type Region = { x: number; y: number; width: number; height: number }
export type Excerpt = {
  measures?: Array<Record<'method' | 'dataset' | 'metric' | 'split' | 'score', string>>
  page: number
  startOffset: number
  endOffset: number
  text: string
  regions: Region[]
}
export type Passage = Excerpt & { ocr?: boolean; documentId: string; filename: string }
export type Page<T> = { ocr?: boolean; page: number; text: string; passages: T[] }
export type Extraction = {
  pages: number
  characters: number
  readable: Page<Excerpt>[]
  warnings: string[]
}
