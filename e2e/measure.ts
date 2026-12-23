// Temporary (#130): how long a start takes on two builds, in turn, on a slow phone's CPU and network.
import { chromium } from '@playwright/test'
import * as data from './data.ts'
import { MadeUpApi } from './app.ts'

const builds = { main: 'http://localhost:4181', branch: 'http://localhost:4182' }
const API = 'https://campuspulse-api-stage.thorsp.net'
const rounds = Number(process.env.ROUNDS ?? 11)
const browser = await chromium.launch({ channel: 'chrome' })
const times: Record<string, number[]> = {}
async function once(build: string, origin: string, path: string, text: string, signedIn: boolean) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  const api = new MadeUpApi()
  await page.clock.setFixedTime(data.NOW)
  await page.route(`${API}/**`, (route) => api.answer(route))
  await page.addInitScript(
    `(${(wanted: string, session: string | null) => {
      const g = globalThis as unknown as Record<string, unknown> & {
        localStorage: { setItem(k: string, v: string): void }
      }
      if (session) g.localStorage.setItem('campuspulse.session', session)
      const doc = g.document as { body: { innerText: string } | null }
      const look = () => {
        if (doc.body?.innerText.includes(wanted)) g.shownAt = performance.now()
        else (g.requestAnimationFrame as (f: () => void) => void)(look)
      }
      look()
    }})(${JSON.stringify(text)}, ${JSON.stringify(signedIn ? JSON.stringify({ refreshToken: 'made-up', userId: data.me.id }) : null)})`,
  )
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  // 1.6 Mbit/s and 150 ms, times 3 for the compression this server doesn't do.
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6e6 / 8) * 3,
    uploadThroughput: 750e3 / 8,
  })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.goto(origin + path)
  await page.waitForFunction('globalThis.shownAt', undefined, { timeout: 60_000 })
  ;(times[`${path} ${build}`] ??= []).push((await page.evaluate('globalThis.shownAt')) as number)
  await context.close()
}
for (let i = 0; i < rounds; i++)
  for (const [build, origin] of i % 2 ? Object.entries(builds).reverse() : Object.entries(builds)) {
    await once(build, origin, '/', 'CampusPulse', false)
    await once(build, origin, '/sign-in', 'Continue with email', false)
    await once(build, origin, '/today', 'B515', true)
    await once(build, origin, '/courses', 'Software testing', true)
  }
for (const [name, all] of Object.entries(times).sort()) {
  const sorted = [...all].sort((a, b) => a - b)
  console.log(
    `MEASURED ${name.padEnd(18)} median ${Math.round(sorted[Math.floor(sorted.length / 2)])} ms  (${sorted.map((x) => Math.round(x)).join(' ')})`,
  )
}
await browser.close()
