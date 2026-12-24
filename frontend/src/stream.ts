import type { Passage } from './passages'

export type Citation = { index: number; quote: string }
export type Result = { missing: string[]; rejected: number; fallbackModel?: string }
const clean = (text: string) => text.replace(/\s+/gu, ' ').trim()

// POST allows the excerpts to stay out of the URL. Decode incrementally because
// a chunk boundary can split both an SSE record and a UTF-8 character.
export async function* readEvents(response: Response) {
  if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('text/event-stream'))
    throw Error('Expected an answer stream from FastAPI.')
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let rest = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) return
      rest = (rest + value).replace(/\r\n/g, '\n')
      if (rest.length > 32768) throw Error('Answer stream exceeded the limit.')
      let end
      while ((end = rest.indexOf('\n\n')) >= 0) {
        const lines = rest.slice(0, end).split('\n')
        rest = rest.slice(end + 2)
        const type = lines.find(line => line.startsWith('event:'))?.slice(6).trim()
        const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5)).join('\n')
        if (!data) continue
        const item = JSON.parse(data)
        if (type === 'error') throw Error(item.message || 'Unable to verify the answer.')
        yield { type, item }
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

export async function readAnswer(response: Response, question: string, sources: Passage[],
  onStart: (count: number) => void, onClaim: (claim: Citation) => void): Promise<Result> {
  let count = 0, started = false
  for await (const { type, item } of readEvents(response)) {
    if (type === 'start' && !started && Number.isInteger(item.omitted) &&
      item.omitted >= 0 && item.omitted < sources.length) {
      started = true
      onStart(item.omitted)
    } else if (started && type === 'claim') {
      const { index, quote } = item
      if (!Number.isInteger(index) || !sources[index] || ++count > 4 ||
        typeof quote !== 'string' || !quote.trim() || quote.length > 1300 ||
        !clean(sources[index].text).includes(quote))
        throw Error('The quotation did not match the selected PDF.')
      onClaim({ index, quote })
    } else if (started && type === 'done' && Array.isArray(item.missing) &&
      item.missing.length <= 5 && item.missing.every((part: unknown) =>
        typeof part === 'string' && part.trim() && question.includes(part)) &&
      Number.isInteger(item.rejected) && item.rejected >= 0) {
      return { missing: item.missing, rejected: item.rejected,
        fallbackModel: typeof item.fallbackModel === 'string' ? item.fallbackModel : undefined }
    } else throw Error('Unexpected response from the answer service.')
  }
  throw Error('Answer stream interrupted. Please retry.')
}
