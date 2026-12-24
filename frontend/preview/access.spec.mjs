import { test, expect } from '@playwright/test'
import { fixture } from '../tests/fixture.mjs'

test('visitors can upload, search and ask across origins without signing in', async ({ page }) => {
  const requests = []
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/')) requests.push(request)
  })
  await page.goto('/')
  await expect(page.getByLabel('Access code')).toHaveCount(0)
  await page.getByLabel('PDF files').setInputFiles({
    name: 'paper.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from(await fixture('paper.pdf', false, 'We used 30 examples.').arrayBuffer()),
  })
  await page.getByRole('searchbox').fill('How many examples?')
  await page.getByRole('searchbox').press('Enter')
  await page.getByRole('button', {name: 'Ask Gemini Flash'}).click()
  await expect(page.locator('blockquote')).toContainText('We used 30 examples.')
  await page.reload()
  await expect(page.getByRole('searchbox')).toBeVisible()
  expect(requests.some(request => request.url().endsWith('/api/answer'))).toBe(true)
  for (const request of requests) expect(await request.headerValue('authorization')).toBeNull()
})
