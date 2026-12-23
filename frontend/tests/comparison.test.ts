import { expect, test } from 'vitest'
import { evidence, readComparison, resolveSources, validateReport, type Report } from '../src/comparison'

const scope = ['first', 'second', 'third']
const sources = ['Alpha', 'Beta', 'Other'].map((text, i) => ({
  documentId: scope[i], filename: 'paper.pdf', text, page: 1, startOffset: 0, endOffset: text.length, regions: []
}))
const report: Report = {
  rows: [{ method: { index: 0, quote: 'Alpha' } }, { method: { index: 1, quote: 'Beta' } }, {}],
  pairs: [{ left: 0, right: 1, kind: 'incomplete', note: 'Missing metric.', refs: [0, 1] }],
  rejected: 0
}

test('identical filenames resolve by document, page and offset without sharing reader metadata', () => {
  const locations = sources.map(evidence)
  expect(locations[0]).not.toHaveProperty('filename')
  expect(locations[0]).not.toHaveProperty('regions')
  expect(resolveSources(locations, [...sources].reverse())).toEqual(sources)
  expect(() => resolveSources([locations[0], locations[0]], sources)).toThrow()
  expect(() => resolveSources([{ ...locations[0], startOffset: 1 }], sources)).toThrow()
  expect(validateReport(report, scope, sources)).toEqual(report)
})

test('reject mismatched columns, altered text and references outside the cited cells', () => {
  const check = (data: Report) => () => validateReport(data, scope, sources)
  expect(check({ ...report, rows: report.rows.slice(1) })).toThrow()
  expect(check({ ...report, rows: [...report.rows].reverse() })).toThrow()
  expect(check({ ...report, rows: [{ method: { index: 0, quote: 'Fake' } }, {}, {}] })).toThrow()
  for (const refs of [[0], [0, 0], [0, 2], [0, 1, 2], [0, 44]])
    expect(check({ ...report, pairs: [{ ...report.pairs[0], refs }] })).toThrow()
  const extra = { ...sources[0], page: 2 }
  const pairs = [{ ...report.pairs[0], refs: [3, 1] }]
  expect(() => validateReport({ ...report, pairs }, scope, [...sources, extra])).toThrow()
})

test('review needs an ordered, complete stream and preserves the omission count', async () => {
  const read = (events: string) => readComparison(
    new Response(events, { headers: { 'Content-Type': 'text/event-stream' } }), scope, sources)
  const start = 'event: start\ndata: {"omitted":1}\n\n'
  const done = 'event: done\ndata: ' + JSON.stringify(report) + '\n\n'
  await expect(read(start + done)).resolves.toEqual({ report, omitted: 1 })
  await expect(read(start)).rejects.toThrow('interrupted')
  await expect(read(done)).rejects.toThrow('Unexpected')
  await expect(read(start + start + done)).rejects.toThrow('Unexpected')
  await expect(read(start + 'event: error\ndata: {"message":"quota"}\n\n')).rejects.toThrow('quota')
})
