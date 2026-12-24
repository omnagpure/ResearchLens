import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:15173',
    channel: process.env.PW_CHANNEL || undefined,
  },
  webServer: [
    { command: 'uv run --frozen uvicorn tests.browser_api:app --port 18001',
      cwd: '../backend', url: 'http://127.0.0.1:18001/api/health' },
    { command: 'npm run dev -- --host 127.0.0.1 --strictPort --port 15173',
      env: { VITE_CACHE_DIR: 'node_modules/.vite-e2e', API_PROXY: 'http://127.0.0.1:18001' }, url: 'http://127.0.0.1:15173' }
  ]
})
