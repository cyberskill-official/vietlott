// Browser tests of what a signed-out visitor sees, against a production build (next build && next start) reading the
// live public data. Run: npm run e2e   (CI: .github/workflows/checks.yml on every pull request)
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e', timeout: 30_000, retries: process.env.CI ? 1 : 0, reporter: process.env.CI ? 'github' : 'list', workers: 1,
  use: { baseURL: 'http://localhost:3100', locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', launchOptions: { args: ['--no-sandbox', '--disable-dev-shm-usage'] } },
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }, { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } }],
  webServer: { command: 'npm run build && npx next start -p 3100', url: 'http://localhost:3100/version', timeout: 240_000, reuseExistingServer: !process.env.CI },
});
