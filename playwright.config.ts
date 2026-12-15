// Browser tests of what a signed-out visitor sees, against a production build (next build && next start) reading the
// live public data. Run: npm run e2e   (CI: .github/workflows/checks.yml on pull requests & local nektos/act)
import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.PLAYWRIGHT_PORT) || 3100;
const defaultWorkers = Math.min(4, Math.max(1, availableParallelism()));
const workers = Number(process.env.PLAYWRIGHT_WORKERS) || defaultWorkers;
const skipBuild =
  process.env.PLAYWRIGHT_SKIP_BUILD === '1' && existsSync('.next/BUILD_ID');

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  workers,
  use: {
    baseURL: `http://localhost:${port}`,
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    launchOptions: {
      ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
        ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
        : {}),
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    },
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
  ],
  webServer: {
    command: skipBuild
      ? `npx next start -p ${port}`
      : `npm run build && npx next start -p ${port}`,
    url: `http://localhost:${port}/version`,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    env: {
      ...process.env,
      ADMIN_STATS_PASSWORD:
        process.env.ADMIN_STATS_PASSWORD || 'e2e-admin-test-pass',
      ADMIN_STATS_SECRET:
        process.env.ADMIN_STATS_SECRET || 'e2e-admin-test-secret-0123456789',
    },
  },
});
