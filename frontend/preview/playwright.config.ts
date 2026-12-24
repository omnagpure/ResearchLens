import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:15176'
const api = 'http://127.0.0.1:18004'
export default defineConfig({
  use: { baseURL, channel: process.env.PW_CHANNEL || undefined },
  webServer: [
    { command: 'uv run --frozen uvicorn tests.browser_api:app --port 18004',
      cwd: '../../backend', url: api + '/healthz',
      env: { RENDER: 'true', FRONTEND_ORIGIN: baseURL, RESEARCHLENS_ACCESS_CODE: 'test-only-code-for-preview-fixture' } },
    { command: 'npm run dev -- --host 127.0.0.1 --strictPort --port 15176', cwd: '..',
      env: { VITE_CACHE_DIR: 'node_modules/.vite-preview-test', VITE_API_URL: api }, url: baseURL }
  ]
})
