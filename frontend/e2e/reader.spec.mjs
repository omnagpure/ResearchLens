import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fixture } from '../tests/fixture.mjs'

export async function upload(page) {
  await page.goto('/')
  await page.getByLabel('PDF files').setInputFiles({
    name: 'sample.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from(await fixture('sample.pdf').arrayBuffer()),
  })
  await expect(page.getByRole('searchbox')).toBeVisible()
  await expect(page.locator('.reader')).toBeHidden()
  await page.getByRole('button', { name: 'Open reader' }).click()
  await expect(page.getByLabel('Original PDF page 1')).toBeVisible()
}

test('extract, highlight, restore offline and delete', async ({ page }) => {
  let uploads = 0
  page.on('request', req => { if (req.url().endsWith('/api/extract')) uploads++ })
  await upload(page)
  await expect(page.locator('.paper i').first()).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Open reader' }).click()
  await expect(page.getByText('Local test text', { exact: true })).toBeVisible()
  expect(uploads).toBe(1)
  await page.getByRole('button', { name: 'Clear all' }).click()
  await expect(page.getByRole('heading', { name: 'Find answers in your documents.' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Find answers in your documents.' })).toBeVisible()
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
  const citation = page.locator('.latest blockquote')
  await expect(citation).toContainText('We used 30 examples.')
  await citation.getByRole('button').click()
  await expect(page.locator('.paper i').first()).toBeVisible()
  await input.fill('What MMLU score did these examples achieve?')
  await expect(citation).toBeVisible()
  await input.press('Enter')
  await expect(page.locator('.turn')).toHaveCount(2)
  await expect(page.locator('.turn').first().locator('blockquote')).toBeHidden()
  await ask.click()
  await expect(page.locator('.refusal')).toContainText('enough evidence')
  await expect(citation).toHaveCount(0)
  await page.locator('.turn > summary').first().click()
  await expect(page.locator('blockquote')).toContainText('We used 30 examples.')
  await page.getByRole('button', { name: 'Clear history' }).click()
  await expect(page.locator('.turn')).toHaveCount(0)
})

test('compare everyday documents and read the matching terms on desktop and mobile', async ({ page }) => {
  await page.goto('/')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const offers = ['Cancellation fees apply after 30 days.', 'No cancellation fees within 14 days.']
  await page.getByLabel('PDF files').setInputFiles(await Promise.all(offers.map(async (text, i) => ({
    name: 'Service agreement ' + (i + 1) + '.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from(await fixture('offer.pdf', false, text).arrayBuffer())
  }))))
  await expect(page.getByText('Files (2/5)')).toBeVisible()
  const shot = async name => {
    if (process.env.RESEARCHLENS_SCREENSHOTS) await page.screenshot({ path: '../tmp/' + name + '.png' })
  }
  await page.evaluate(() => document.fonts.ready)
  await shot('documents')
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
  await page.getByText('Compare the cancellation terms.').click()
  const query = page.getByRole('searchbox')
  await expect(query).toHaveValue('Compare the cancellation terms.')
  await query.press('Enter')
  const table = page.getByRole('table')
  await expect(table.getByRole('cell')).toHaveText(offers.map(text => 'p. 1' + text))
  await expect(page.locator('main')).not.toContainText(/papers|dataset|study design|workspace/i)
  await shot('agreements')
  await table.getByRole('button').last().click()
  await expect(page.locator('.tools strong')).toHaveText('Service agreement 2.pdf')
  await expect(page.locator('.passages [aria-pressed=true]')).toContainText(offers[1])
  await shot('agreements-reader')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await shot('agreements-mobile')
  for (const width of [320, 390, 768, 981, 1024, 1280]) {
    await page.setViewportSize({ width, height: 720 })
    for (const el of ['.workspace', '.composer', '.thread', '.matrix']) {
      expect(await page.locator(el).evaluate(e => e.scrollWidth <= e.clientWidth + 1), el + ' at ' + width).toBe(true)
    }
  }
})

async function compare(page, query) {
  await expect(page.getByText('Files (3/5)')).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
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
  const score = page.locator('.latest .matrix .score')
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
  const score = page.locator('.latest .matrix .score')
  await expect(score).toContainText(/Missing.*83\.1.*89\.8/)
  await expect(page.locator('.interpretation.design')).toContainText('6.7 points')
  for (const [i, number] of [7, 9].entries()) {
    await score.getByRole('button').nth(i).click()
    await expect(page.getByLabel('Original PDF page ' + number)).toBeVisible()
    await expect(page.locator('.paper i').first()).toBeVisible()
    await expect(page.locator('.passages [aria-pressed=true]')).toContainText(i ? '89.8' : '83.1')
  }
  await page.getByRole('row', { name: /Conditions/ }).getByRole('button', { name: /page 8,/ }).click()
  await expect(page.getByLabel('Original PDF page 8')).toBeVisible()
  await expect(page.locator('.passages [aria-pressed=true]')).toContainText('additional QA datasets')
  await page.getByRole('searchbox').fill('Which of the three papers reports the highest MMLU accuracy?')
  await page.getByRole('button', { name: 'Build comparison' }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await expect(page.locator('.latest .comparison .summary')).toContainText('No supported values')
  await expect(score.getByRole('button')).toHaveCount(0)
  await expect(page.locator('.latest .interpretation')).toHaveCount(0)
})

test('keyboard navigation, collapsible panels and a remembered theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Find answers in your documents.' })).toBeVisible()
  if (process.env.RESEARCHLENS_SCREENSHOTS) {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: '../tmp/welcome.png' })
  }
  await page.getByRole('button', { name: 'Use light theme' }).click()
  await upload(page)
  await page.getByRole('button', { name: 'Use dark theme' }).click()
  await expect(page.getByRole('button', { name: 'Use light theme' })).toBeVisible()
  const header = page.getByRole('banner')
  await expect(header).toContainText('1 document')
  await header.getByRole('button', { name: 'Quick guide' }).click()
  await expect(page.getByRole('dialog')).toContainText('Find passages')
  await page.keyboard.press('Escape')
  await expect(header.getByRole('button', { name: 'Quick guide' })).toBeFocused()
  await page.getByRole('button', { name: 'Collapse library' }).click()
  await expect(page.getByRole('complementary')).toBeHidden()
  await page.getByRole('button', { name: 'Show library' }).click()
  await expect(page.getByRole('complementary')).toBeVisible()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('button', { name: 'Close reader' }).click()
  await expect(page.locator('.reader')).toBeHidden()
  await page.getByRole('button', { name: 'Open reader', exact: true }).click()
  await expect(page.locator('.reader')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Fit width' })).toHaveText('125%')
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('/')
  await expect(page.getByRole('searchbox')).toBeFocused()
  if (process.env.RESEARCHLENS_SCREENSHOTS) await page.screenshot({ path: '../tmp/desktop-dark.png' })
})

test('embedding quota automatically returns keyword passages for the same question', async ({ page }) => {
  await upload(page)
  await page.route('**/api/health', route => route.fulfill({ json: { vectors: true } }))
  await page.route('**/api/search', route => route.fulfill({
    status: 429, json: { detail: 'Gemini quota reached.' }
  }), { times: 1 })
  await page.getByRole('button', { name: 'Hybrid' }).click()
  await page.getByRole('searchbox').fill('local')
  await page.getByRole('searchbox').press('Enter')
  await expect(page.locator('.turn')).toContainText('Showing keyword results')
  await expect(page.locator('.search li')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Keyword', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('cancel slow indexing, recover from failure and retry without losing the question', async ({ page }) => {
  await upload(page)
  await page.route('**/api/health', route => route.fulfill({ json: { vectors: true } }))
  let release
  const gate = new Promise(resolve => { release = resolve })
  await page.route('**/api/search', async route => {
    await gate
    await route.fulfill({ json: [] })
  }, { times: 1 })
  await page.getByRole('button', { name: 'Hybrid' }).click()
  const query = page.getByRole('searchbox')
  await query.fill('local')
  const sent = page.waitForRequest('**/api/search')
  await query.press('Enter')
  await sent
  await expect(page.getByRole('progressbar')).toBeVisible()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect(page.getByRole('button', { name: 'Fit width' })).toContainText('125%')
  await page.getByRole('button', { name: 'Cancel' }).click()
  release()
  await expect(query).toHaveValue('local')
  await expect(page.getByRole('alert')).toContainText('cancelled')
  await page.getByRole('button', { name: 'Keyword' }).click()
  await page.route('**/api/search', route => route.fulfill({
    status: 503, json: { detail: 'Search temporarily unavailable.' }
  }), { times: 1 })
  await query.press('Enter')
  await expect(page.getByRole('alert')).toContainText('temporarily unavailable')
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.locator('.search li')).toHaveCount(1)
  await expect(page.locator('.turn')).toHaveCount(1)
})

test('mobile library, verified answer, comparison and reading position', async ({ page }) => {
  test.skip(!papers.every(file => existsSync(file)), 'Requires the local evaluation PDFs')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByLabel('PDF files').setInputFiles(papers)
  const nav = page.getByRole('navigation')
  const tab = name => nav.getByRole('button', { name })
  await expect(tab('Find')).toHaveAttribute('aria-pressed', 'true', { timeout: 15000 })
  await tab('Files').click()
  await expect(page.getByText('Files (3/5)')).toBeVisible()
  await page.getByRole('checkbox').first().uncheck()
  await tab('Find').click()
  await expect(page.getByText(/2 of 3 PDFs selected/)).toBeVisible()
  const input = page.getByRole('searchbox')
  await input.fill('How many words in BooksCorpus and English Wikipedia?')
  await input.press('Enter')
  await page.getByRole('button', { name: 'Ask Gemini Flash' }).click()
  await expect(page.locator('blockquote')).toContainText('800M words')
  if (process.env.RESEARCHLENS_SCREENSHOTS) await page.screenshot({ path: '../tmp/mobile-answer.png' })
  await page.locator('blockquote button').first().click()
  await expect(page.locator('.paper i').first()).toBeVisible()
  await tab('Find').click()
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
  await input.fill('Compare SQuAD 2.0 test F1 for BERT-Large and RoBERTa')
  await page.getByRole('button', { name: 'Build comparison' }).click()
  await expect(page.locator('.score')).toContainText(/83\.1.*89\.8/)
  await expect(page.locator('.score')).toBeInViewport({ ratio: 0.98 })
  if (process.env.RESEARCHLENS_SCREENSHOTS) await page.screenshot({ path: '../tmp/mobile-compare.png' })
  await page.locator('.score button').last().click()
  await expect(page.getByLabel('Original PDF page 9')).toBeVisible()
  await expect(page.locator('.paper i').first()).toBeInViewport()
  if (process.env.RESEARCHLENS_SCREENSHOTS) await page.screenshot({ path: '../tmp/mobile-reader.png' })
  await page.getByRole('button', { name: 'Zoom in' }).click()
  const preview = page.locator('.preview')
  await preview.evaluate(el => el.scrollTop = 105)
  await tab('Find').click()
  await expect(page.locator('.score')).toBeVisible()
  await tab('Reader').click()
  await expect(page.getByLabel('Original PDF page 9')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Fit width' })).toContainText('125%')
  expect(await preview.evaluate(el => el.scrollTop)).toBe(105)
  await preview.evaluate(el => el.scrollTop = el.scrollHeight)
  await tab('Find').click()
  await page.locator('.score button').last().click()
  await expect(page.locator('.paper i').first()).toBeInViewport()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'Fit width' }).click()
  await expect(page.getByRole('button', { name: 'Fit width' })).toContainText('100%')
  if (process.env.RESEARCHLENS_SCREENSHOTS) await page.screenshot({ path: '../tmp/desktop-compare.png' })
  await page.getByRole('button', { name: 'Expand reader' }).click()
  await expect(page.locator('.paper i').first()).toBeInViewport()
  await expect(page.locator('.passages h2')).toBeInViewport({ ratio: 1 })
  if (process.env.RESEARCHLENS_SCREENSHOTS) await page.screenshot({ path: '../tmp/reading.png' })
})

test('a failed upload stays visible on narrow screens alongside readable files', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await page.getByLabel('PDF files').setInputFiles([
    { name: 'empty.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) },
    { name: 'sample.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await fixture('sample.pdf').arrayBuffer()) },
  ])
  await expect(page.getByText('This PDF is empty.')).toBeVisible()
  await expect(page.getByText('Files (1/5)')).toBeVisible()
  await page.getByRole('button', { name: 'Remove empty.pdf' }).click()
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await page.getByRole('searchbox').fill('local')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.locator('.search li button').click()
  await expect(page.getByLabel('Original PDF page 1')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(page.locator('.search li button[aria-current=true]')).toBeFocused()
})

test('quick guides work on desktop and small screens', async ({ page }) => {
  await page.goto('/')
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await expect(page.getByRole('heading', { name: 'Find answers in your documents.' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const guide = page.getByRole('dialog')
  await page.getByRole('button', { name: /Find passages/ }).click()
  await expect(guide.getByRole('heading')).toHaveText('Find passages')
  await guide.getByText('Next').click()
  await expect(guide.getByRole('heading')).toHaveText('Compare documents')
  await page.keyboard.press('Escape')
  await page.getByRole('heading', { name: 'Find answers in your documents.' }).click()
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(10, 10, 10)')
  await page.getByRole('button', { name: 'Use light theme' }).click()
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 850 })
    await expect(page.getByRole('button', { name: 'Choose PDFs' })).toBeInViewport()
    await expect(page.getByRole('button', { name: 'Use dark theme' })).toBeInViewport({ ratio: 1 })
    expect(await page.locator('.welcome').evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true)
    if (process.env.RESEARCHLENS_SCREENSHOTS) await page.screenshot({ path: '../tmp/home-' + width + '.png' })
  }
  await page.getByRole('button', { name: 'Use dark theme' }).click()
  const choose = page.getByRole('button', { name: 'Choose PDFs' })
  await expect(choose).toHaveCSS('background-color', 'rgb(237, 237, 237)')
  await expect(choose).toHaveCSS('box-shadow', /rgba\(0, 0, 0,/)
  await expect(choose).toHaveCSS('transition-duration', '0s')
  if (process.env.RESEARCHLENS_SCREENSHOTS) {
    await page.screenshot({ path: '../tmp/home-night.png' })
    await page.setViewportSize({ width: 1440, height: 850 })
    await page.screenshot({ path: '../tmp/home-dark-desktop.png' })
    await page.setViewportSize({ width: 320, height: 850 })
  }
  await page.getByRole('button', { name: /Check citations/ }).click()
  await expect(guide.getByRole('heading')).toHaveText('Check citations')
  await guide.getByText('Done').click()
  await expect(guide).toBeHidden()
})

test('reader expansion, highlighting, and returning to a search', async ({ page }) => {
  await upload(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const input = page.getByRole('searchbox')
  await input.fill('local')
  await input.press('Enter')
  await expect(page.locator('.search mark')).toHaveText('Local')
  await expect(page.locator('.thumbnail')).toBeVisible()
  await page.getByRole('button', { name: 'Expand reader' }).click()
  await expect(input).toBeHidden()
  await expect(page.getByRole('complementary')).toBeHidden()
  const marker = page.getByRole('button', { name: 'Highlight passage' })
  await marker.click()
  await expect(page.locator('.paper i').first()).toHaveCSS('opacity', '0')
  await page.keyboard.press('Escape')
  await expect(input).toBeFocused()
  await page.locator('.search li button').first().click()
  await expect(marker).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.paper i').first()).toHaveCSS('opacity', '1')
  await page.getByRole('button', { name: 'Expand reader' }).click()
  await page.getByRole('button', { name: 'Exit full reader' }).click()
  await expect(page.locator('.search li button')).toBeVisible()
})

test('OCR reads the scanned page, links a verified quote and restores without reprocessing', async ({ page }) => {
  const buffer = execFileSync('uv', ['run', '--frozen', 'python', 'tests/scan_fixture.py'], {
    cwd: resolve('../backend'),
  })
  let uploads = 0
  page.on('request', req => { if (req.url().endsWith('/api/extract')) uploads++ })
  await page.goto('/')
  await page.getByLabel('PDF files').setInputFiles({ name: 'survey.pdf', mimeType: 'application/pdf', buffer })
  await expect(page.locator('aside .ocr-note')).toContainText('OCR · 1 page')
  await expect(page.locator('.reader .ocr-note')).toHaveCount(0)
  const query = page.getByRole('searchbox')
  await query.fill('How many volunteers did the survey include?')
  await query.press('Enter')
  await expect(page.locator('.search li').first()).toContainText('OCR · p. 2')
  await page.getByRole('button', { name: 'Ask Gemini Flash' }).click()
  await expect(page.locator('blockquote')).toContainText('240 volunteers')
  await page.getByRole('button', { name: /survey.pdf · page 2 · OCR/ }).click()
  await expect(page.getByLabel('Original PDF page 2')).toBeVisible()
  await expect(page.locator('.reader .ocr-note')).toBeVisible()
  await expect(page.locator('.paper i').first()).toBeInViewport()
  if (process.env.RESEARCHLENS_SCREENSHOTS) await page.screenshot({ path: '../tmp/scan-citation.png' })
  await page.reload()
  await expect(page.locator('aside .ocr-note')).toContainText('OCR · 1 page')
  await page.getByRole('button', { name: 'Open reader' }).click()
  await page.getByRole('button', { name: 'Next readable page' }).click()
  await expect(page.locator('.passages [aria-pressed=true]')).toContainText('240 volunteers')
  await expect(page.locator('.reader .ocr-note')).toBeVisible()
  expect(uploads).toBe(1)

  await page.getByLabel('PDF files').setInputFiles({
    name: 'benchmark.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from(await fixture('benchmark.pdf', false, 'Beta achieved 86 F1 on the Atlas test split.').arrayBuffer()),
  })
  await expect(page.getByText('Files (2/5)')).toBeVisible()
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
  await query.fill('Compare Atlas test F1')
  await query.press('Enter')
  await expect(page.locator('.matrix .score')).toContainText(/80.*86/)
  await expect(page.locator('.comparison .ocr-note')).toBeVisible()
  await page.locator('.matrix .score').getByRole('button', { name: /page 2 · OCR/ }).click()
  await expect(page.locator('.passages [aria-pressed=true]')).toContainText('80 F1')
})

test('resize the reader and return to the selected result on mobile', async ({ page }) => {
  await upload(page)
  const divider = page.getByRole('separator', { name: 'Resize PDF reader' })
  const reader = page.getByRole('region', { name: 'PDF reader', exact: true })
  const before = (await reader.boundingBox()).width
  const box = await divider.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + 40)
  await page.mouse.down()
  await page.mouse.move(box.x - 70, box.y + 40)
  await page.mouse.up()
  expect((await reader.boundingBox()).width).toBeGreaterThan(before + 40)
  await divider.press('End')
  await expect(divider).toHaveAttribute('aria-valuenow', '65')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('researchlens-reader-width'))).toBe('65')
  await page.reload()
  await page.getByRole('button', { name: 'Open reader' }).click()
  await expect(divider).toHaveAttribute('aria-valuenow', '65')
  await divider.dblclick()
  await expect(divider).toHaveAttribute('aria-valuenow', '48')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await page.getByRole('searchbox').fill('local')
  await page.getByRole('searchbox').press('Enter')
  const result = page.locator('.search li button').first()
  await result.click()
  await page.getByRole('button', { name: 'Back to results' }).click()
  await expect(result).toBeFocused()
  await expect(result).toHaveAttribute('aria-current', 'true')
})
