import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e', fullyParallel: false, workers: 1, timeout: 90_000,
  expect: { timeout: 15_000 }, reporter: 'list',
  use: {
    baseURL: process.env.TEST_BASE_URL ?? 'http://127.0.0.1:5173', ...devices['Desktop Chrome'],
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {},
    trace: 'retain-on-failure', screenshot: 'only-on-failure',
  },
  webServer: { command: process.env.TEST_BASE_URL ? 'npm run preview:cloudflare' : 'npm run dev', url: `${process.env.TEST_BASE_URL ?? 'http://127.0.0.1:5173'}/api/health`, reuseExistingServer: !process.env.CI, timeout: 60_000 },
});
