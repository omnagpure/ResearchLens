import { expect, test } from '@playwright/test'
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
