import { test, expect } from '@playwright/test'
import { fixture } from '../tests/fixture.mjs'

test('private preview authenticates across origins and locks on reload', async ({ page }) => {
  await page.goto('/')
  const input = page.getByLabel('Access code')
  const open = page.getByRole('button', {name: 'Open workspace'})
  await input.fill('incorrect-code-for-preview-fixture')
  await open.click()
  await expect(page.getByRole('alert')).toContainText('valid preview access code')
  await input.fill('test-only-code-for-preview-fixture')
  await open.click()
  await page.getByLabel('PDF files').setInputFiles({
    name: 'paper.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from(await fixture('paper.pdf', false, 'We used 30 examples.').arrayBuffer()),
  })
  await page.getByRole('searchbox').fill('How many examples?')
  await page.getByRole('searchbox').press('Enter')
  await page.getByRole('button', {name: 'Ask Gemini Flash'}).click()
  await expect(page.locator('blockquote')).toContainText('We used 30 examples.')
  await page.reload()
  await expect(input).toBeVisible()
  await expect(page.getByRole('searchbox')).toHaveCount(0)
})
