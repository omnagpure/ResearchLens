import { expect, test } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fixture } from '../tests/fixture.mjs'

export async function upload(page) {
  await page.goto('/')
  await page.getByLabel('PDF files').setInputFiles({
    name: 'sample.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from(await fixture('sample.pdf').arrayBuffer()),
  })
  await expect(page.getByLabel('Original PDF page 1')).toBeVisible()
}

test('extract, highlight, restore offline and delete', async ({ page }) => {
  let uploads = 0
  page.on('request', req => { if (req.url().endsWith('/api/extract')) uploads++ })
  await upload(page)
  await expect(page.locator('.paper i').first()).toBeVisible()
  await page.reload()
  await expect(page.getByText('Local test text', { exact: true })).toBeVisible()
  expect(uploads).toBe(1)
  await page.getByRole('button', { name: 'Clear all' }).click()
  await expect(page.getByText('Drop your PDFs here')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Drop your PDFs here')).toBeVisible()
})

test('BM25 searches only selected files and opens the matching page', async ({ page }) => {
  await upload(page)
  const input = page.getByRole('searchbox')
  await input.fill('local')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  const result = page.locator('.search li button').first()
  await expect(result).toContainText('sample.pdf')
  await result.click()
  await expect(page.locator('.passages [aria-pressed=true]')).toContainText('Local test text')
  await page.getByRole('checkbox').uncheck()
  await expect(result).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeDisabled()
})

test('stream a verified citation, open its page, then decline an unsupported metric', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('PDF files').setInputFiles({
    name: 'paper.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from(await fixture('paper.pdf', false, 'We used 30 examples.').arrayBuffer()),
  })
  const input = page.getByRole('searchbox')
  await input.fill('How many examples?')
  await input.press('Enter')
  const ask = page.getByRole('button', { name: 'Ask Gemini Flash' })
  await ask.click()
  const citation = page.locator('blockquote')
  await expect(citation).toContainText('We used 30 examples.')
  await citation.getByRole('button').click()
  await expect(page.locator('.paper i').first()).toBeVisible()
  await input.fill('What MMLU score did these examples achieve?')
  await expect(citation).toHaveCount(0)
  await input.press('Enter')
  await ask.click()
  await expect(page.locator('.refusal')).toContainText('enough evidence')
  await expect(citation).toHaveCount(0)
})

async function compare(page, query) {
  await expect(page.getByText('Files (3/5)')).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: 'Compare papers' }).click()
  await page.getByRole('searchbox').fill(query)
  await page.getByRole('button', { name: 'Build comparison' }).click()
  await expect(page.getByRole('table')).toBeVisible()
}

test('compare, recover from a provider outage, verify added details and reset on selection', async ({ page }) => {
  await page.goto('/')
  const papers = [
    'Alpha achieved 80 F1 on the Atlas test split. Further validation is needed.',
    'Beta achieved 86 F1 on the Atlas test split.',
    'Other results are inconclusive.'
  ]
  await page.getByLabel('PDF files').setInputFiles(await Promise.all(papers.map(async (text, i) => ({
    name: i + '.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from(await fixture('example.pdf', false, text).arrayBuffer())
  }))))
  await compare(page, 'Compare Atlas test F1')
  const score = page.locator('.matrix .score')
  await expect(score).toContainText(/80.*86.*Missing/)
  await expect(page.locator('.interpretation')).toContainText('6 points')
  await score.getByRole('button').last().click()
  await expect(page.locator('.reader .tools strong')).toHaveText('1.pdf')
  await expect(page.locator('.passages [aria-pressed=true]')).toContainText('Beta achieved')
  const review = page.getByRole('button', { name: 'Review with Gemini' })
  await page.route('**/api/compare', route => route.fulfill({
    status: 503, json: { detail: 'Gemini unavailable.' }
  }), { times: 1 })
  await review.click()
  await expect(page.locator('.comparison .warning')).toContainText('still available')
  await expect(score).toContainText('86')
  await expect(page.getByRole('table')).not.toContainText('Further validation')
  await review.click()
  await expect(page.getByText('Gemini review complete')).toBeVisible()
  await expect(page.getByRole('table')).toContainText('Further validation is needed.')
  await page.getByRole('checkbox').first().uncheck()
  await expect(page.getByRole('table')).toHaveCount(0)
})

const papers = ['1706.03762v7', '1810.04805v2', '1907.11692v1']
  .map(id => resolve('../tmp/papers', id + '.pdf'))

test('public Q08 scores link to the correct benchmark tables', async ({ page }) => {
  test.skip(!papers.every(file => existsSync(file)), 'Requires the local evaluation PDFs')
  await page.goto('/')
  await page.getByLabel('PDF files').setInputFiles(papers)
  await compare(page, 'Which single model reported higher SQuAD 2.0 test F1, BERT-Large or RoBERTa? Does the comparison isolate the effect of masking?')
  const score = page.locator('.matrix .score')
  await expect(score).toContainText(/Missing.*83\.1.*89\.8/)
  await expect(page.locator('.interpretation.design')).toContainText('6.7 points')
  for (const [i, number] of [7, 9].entries()) {
    await score.getByRole('button').nth(i).click()
    await expect(page.getByLabel('Original PDF page ' + number)).toBeVisible()
    await expect(page.locator('.paper i').first()).toBeVisible()
    await expect(page.locator('.passages [aria-pressed=true]')).toContainText(i ? '89.8' : '83.1')
  }
  await page.getByRole('row', { name: /Study design/ }).getByRole('button', { name: /page 8,/ }).click()
  await expect(page.getByLabel('Original PDF page 8')).toBeVisible()
  await expect(page.locator('.passages [aria-pressed=true]')).toContainText('additional QA datasets')
  await page.getByRole('searchbox').fill('Which of the three papers reports the highest MMLU accuracy?')
  await page.getByRole('button', { name: 'Build comparison' }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await expect(page.locator('.comparison .summary')).toContainText('No supported values')
  await expect(score.getByRole('button')).toHaveCount(0)
  await expect(page.locator('.interpretation')).toHaveCount(0)
})
