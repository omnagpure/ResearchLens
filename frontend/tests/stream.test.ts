import { test, expect } from 'vitest'
import { readAnswer } from '../src/stream'

const quote = 'The model used 20 examples from Zürich.'
const sources = [{ text: quote, documentId: 'doc', filename: 'test.pdf', page: 1,
  startOffset: 0, endOffset: quote.length, regions: [] }]

function read(text: string) {
  const stream = new ReadableStream({
    start(controller) {
      for (const byte of new TextEncoder().encode(text))
        controller.enqueue(new Uint8Array([byte]))
      controller.close()
    },
  })
  const claims: unknown[] = []
  const response = new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } })
  return readAnswer(response, 'How many examples?', sources, () => {}, c => claims.push(c))
    .then(result => ({ claims, result }))
}

const start = 'event: start\r\ndata: {"omitted":0}\r\n\r\n'
const claim = 'event: claim\ndata: ' + JSON.stringify({ index: 0, quote }) + '\n\n'
const done = 'event: done\ndata: {"missing":[],"rejected":0}\n\n'

test('UTF-8, CRLF and chunk boundaries round-trip', async () => {
  expect(await read(start + claim + done)).toEqual({
    claims: [{ index: 0, quote }], result: { missing: [], rejected: 0 }
  })
})

test('invalid quotes, indexes and incomplete streams fail closed', async () => {
  for (const invalid of [claim.replace('20', '99'), claim.replace('0,', '1,')])
    await expect(read(start + invalid + done)).rejects.toThrow('quotation')
  await expect(read(start + claim)).rejects.toThrow('interrupted')
  await expect(read(start + done.replace('[]', '["fabricated"]'))).rejects.toThrow('Unexpected')
})
