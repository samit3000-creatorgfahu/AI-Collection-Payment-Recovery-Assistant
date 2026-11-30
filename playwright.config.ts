import { defineConfig } from '@playwright/test'

const port = Number(process.env.VOYAGER_TEST_PORT || 5173)
const baseURL = 'http://127.0.0.1:' + port

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.e2e.ts',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 1000 },
    channel: process.env.VOYAGER_USE_CHROME === '1' ? 'chrome' : undefined,
  },
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: baseURL + '/',
    reuseExistingServer: true,
  },
})
