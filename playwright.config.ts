import { defineConfig } from '@playwright/test'

// Runs against a real (non-production-mode) build so the `__discDrop` test hook exists.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  reporter: 'list',
  use: { baseURL: 'http://localhost:5300' },
  webServer: {
    command: 'vite build --mode test --outDir dist-test && vite preview --outDir dist-test --port 5300 --strictPort',
    url: 'http://localhost:5300',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
