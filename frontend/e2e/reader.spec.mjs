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
