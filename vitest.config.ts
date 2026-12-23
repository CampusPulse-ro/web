import { defineConfig } from 'vitest/config'

/**
 * Unit tests for the pure logic, beside the code they test (`*.test.ts`). They run in jsdom, in a
 * time zone that isn't the campus's, so a date read in the device's own zone fails. The app's own
 * Vite plugins (service worker, hosting) aren't needed here.
 */
process.env.TZ = 'America/New_York'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    unstubGlobals: true,
    env: { VITE_API_BASE: 'https://api.test' },
  },
})
