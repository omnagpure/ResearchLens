import { test, expect } from '@playwright/test'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { setTimeout as pause } from 'node:timers/promises'

const spec = JSON.parse(readFileSync('../evaluation/questions.json', 'utf8'))
const out = '../tmp/phase7'
mkdirSync(out, { recursive: true })
const files = Object.values(spec.documents).map(d => '../tmp/papers/' + d.file)

async function upload(page, paths) {
  await page.goto('/')
  await page.getByLabel('PDF files').setInputFiles(paths)
  await expect(page.getByRole('button', { name: 'Add PDFs' })).toBeEnabled({timeout: 30000})
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(paths.length)
}

test('cold load and loaded PDF citations', async ({ browser, page, baseURL }) => {
  const cold = [], highlights = []
  for (let i = 0; i < 20; i++) {
    const fresh = await browser.newPage()
    await fresh.goto(baseURL, {waitUntil: 'commit'})
    await fresh.getByRole('button', {name: 'Choose PDFs'}).click({trial: true})
    cold.push(Math.round(await fresh.evaluate(() => performance.now())))
    await fresh.close()
  }
  await upload(page, files)
  await page.getByRole('button', {name: 'Compare', exact: true}).click()
  await page.getByRole('searchbox').fill(spec.questions.find(q => q.id === 'Q08').question)
  await page.getByRole('button', {name: 'Build comparison'}).click()
  const links = page.locator('.latest .matrix .score').getByRole('button')
  await expect(links).toHaveCount(2)
  for (let i = 0; i < 20; i++) {
    const second = i % 2
    const target = page.getByLabel('Original PDF page ' + (second ? 9 : 7))
    const start = performance.now()
    await links.nth(second).click()
    await target.waitFor({state: 'visible'})
    await page.locator('.paper[data-highlight=true] i').first().waitFor({state: 'visible'})
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
    highlights.push(Math.round(performance.now() - start))
    await expect(page.locator('.passages [aria-pressed=true]')).toContainText(second ? '89.8' : '83.1')
  }
  const data = { browser: browser.version(), cold, highlights }
  writeFileSync(out + '/browser.json', JSON.stringify(data))
  console.log(data)
})

test('restore saved workspace without HTTP cache', async ({ page, context }) => {
  await upload(page, files)
  await page.close()
  // Playwright routing disables HTTP caching but preserves the library in IndexedDB.
  await context.route('**/*', route => route.continue())
  const restore = []
  for (let i = 0; i < 20; i++) {
    const fresh = await context.newPage()
    await fresh.goto('/', {waitUntil: 'commit'})
    await fresh.getByText('Files (3/5)').waitFor()
    await fresh.getByRole('button', {name: 'Add PDFs'}).waitFor()
    await fresh.getByRole('searchbox').click({trial: true})
    restore.push(Math.round(await fresh.evaluate(() => performance.now())))
    await expect(fresh.getByRole('checkbox', {checked:true})).toHaveCount(3)
    await fresh.close()
  }
  writeFileSync(out + '/restore.json', JSON.stringify(restore))
  console.log(restore)
})

test('live public answers', async ({page}) => {
  test.skip(process.env.PHASE7_LIVE !== 'yes', 'Requires explicit Gemini opt-in')
  await upload(page, files)
  let next = 0
  for (const q of spec.questions) {
    const path = out + '/' + q.id + '.json'
    if (existsSync(path)) continue
    await pause(Math.max(0, next - Date.now()))
    const input = page.getByRole('searchbox')
    await input.fill(q.question)
    const start = performance.now()
    await input.press('Enter')
    const answer = page.locator('.latest .answer')
    const ask = answer.getByRole('button', {name: 'Ask Gemini Flash'})
    await ask.waitFor({timeout: 10000})
    const sources = await page.locator('.latest li button strong').allTextContents()
    const sent = page.waitForResponse(r => r.url().endsWith('/api/answer'), {timeout: 125000})
    await ask.click()
    next = Date.now() + 12500
    const response = await sent
    await answer.locator('blockquote, .refusal, .warning').first().waitFor({timeout: 125000})
    const ms = Math.round(performance.now() - start)
    await ask.waitFor()
    const claims = await answer.locator('blockquote').evaluateAll(nodes => nodes.map(node => ({
      quote: node.querySelector('p').textContent.slice(1, -1),
      citation: node.querySelector('button').textContent
    })))
    const messages = await answer.locator('[role=status] > p').allTextContents()
    const refused = messages.some(m => m.includes('do not contain enough evidence'))
    const error = !claims.length && !refused ? messages.join(' ') : ''
    writeFileSync(path, JSON.stringify({id:q.id, ms, claims, messages, refused, error, sources}, null, 2))
    console.log(q.id, ms, claims.length, error)
    await page.getByRole('button', {name: 'Clear history'}).click()
    if (response.status() === 429 || /Gemini quota reached|not configured/i.test(error))
      throw Error('Gemini unavailable. Saved results can be resumed later.')
  }
})
