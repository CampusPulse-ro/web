import { defineConfig } from '@playwright/test'

/**
 * Smoke tests: a few whole flows in a real browser, on the built app (`bun run build` first),
 * against a made-up API (`e2e/app.ts`). They use the Chrome that is installed, here and on GitHub's
 * runners, so nothing is downloaded.
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // One slow moment of the runner shouldn't hold up a PR; it is reported as flaky.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  timeout: 20_000,
  expect: { timeout: 5_000 },
  use: {
    channel: 'chrome',
    baseURL: 'http://localhost:4173',
    locale: 'en-GB',
    timezoneId: 'Europe/Bucharest',
    // Its files would answer for the build under test.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    {
      name: 'phone',
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
  webServer: {
    command: 'bun run preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
})
