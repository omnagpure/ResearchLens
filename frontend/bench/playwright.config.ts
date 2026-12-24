import { defineConfig } from '@playwright/test'

const live = process.env.PHASE7_LIVE === 'yes'
const api = live ? 18002 : 18003
const baseURL = 'http://127.0.0.1:' + (live ? 15174 : 15175)
export default defineConfig({
  workers: 1,
  outputDir: live ? '../../tmp/phase7-live-test' : '../../tmp/phase7-local-test',
  timeout: 20 * 60_000,
  use: { baseURL, channel: process.env.PW_CHANNEL || undefined },
  webServer: [
    { command: 'uv run --frozen uvicorn app.main:app --port ' + api,
      cwd: '../../backend', url: 'http://127.0.0.1:' + api + '/api/health' },
    { command: 'npm exec -- vite preview --host 127.0.0.1 --strictPort --port ' + new URL(baseURL).port,
      cwd: '..', env: { API_PROXY: 'http://127.0.0.1:' + api }, url: baseURL }
  ]
})
