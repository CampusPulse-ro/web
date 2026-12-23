// @ts-nocheck
// Temporary (#199): closing a panel on the course page at 1440, CPU slowed 4x, on two builds in turn.
import { chromium } from '@playwright/test'
import * as data from './data.ts'
import { MadeUpApi } from './app.ts'

const builds = { main: 'http://localhost:4181', branch: 'http://localhost:4182' }
const API = 'https://campuspulse-api-stage.thorsp.net'
const browser = await chromium.launch({ channel: 'chrome' })
const small = data.contents(3)
const like = small.sections[0].items[0]
// As long as a real course: twelve sections of eight.
const contents = {
  ...small,
  parts: [{ part: 'lab', count: 96 }],
  sections: small.sections.map((s, i) => ({
    ...s,
    items: [
      ...s.items,
      ...Array.from({ length: 7 }, (_, j) => ({
        ...like,
        cmid: 5000 + i * 10 + j,
        name: `Lab ${i + 1}, part ${j + 1}`,
      })),
    ],
  })),
}
const got = {}
async function round(build, origin) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  const api = new MadeUpApi()
  await page.clock.setFixedTime(data.NOW)
  await page.route(`${API}/**`, (route) =>
    /\/courses\/3\/contents$/.test(new URL(route.request().url()).pathname)
      ? route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: contents })
      : api.answer(route),
  )
  await page.addInitScript(
    `localStorage.setItem('campuspulse.session', ${JSON.stringify(JSON.stringify({ refreshToken: 'made-up', userId: data.me.id }))})`,
  )
  await page.goto(origin + '/courses/3')
  const row = page.locator('#item-84')
  await row.waitFor()
  await page.waitForTimeout(3000)
  await row.scrollIntoViewIfNeeded()
  const cdp = await context.newCDPSession(page)
  for (const time of ['1st', '2nd']) {
    await row.click()
    await page.getByRole('heading', { level: 2, name: 'Lab 4 report' }).waitFor()
    await page.waitForTimeout(1500)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await page.evaluate(
      () =>
        void (globalThis.seen = new Promise((done) => {
          const cards = () => document.querySelectorAll('aside h2, aside h3').length
          const before = cards()
          addEventListener(
            'keydown',
            (e) => {
              const from = e.timeStamp
              let last = from,
                first = 0,
                longest = 0,
                side = 0
              const look = () => {
                const ch = new MessageChannel()
                ch.port1.onmessage = () => {
                  const now = performance.now()
                  first ||= now - from
                  longest = Math.max(longest, now - last)
                  last = now
                  if (!side && cards() > before) side = now - from
                  if (now - from > 1400) done({ first, longest, side })
                  else requestAnimationFrame(look)
                }
                ch.port2.postMessage(0)
              }
              requestAnimationFrame(look)
            },
            { capture: true, once: true },
          )
        })),
    )
    await page.keyboard.press('Escape')
    const result = await page.evaluate(() =>
      Promise.race([
        globalThis.seen,
        new Promise((_, no) => setTimeout(() => no(new Error('no close seen')), 9000)),
      ]),
    )
    for (const [k, v] of Object.entries(result))
      ((got[`${time} close ${k.padEnd(8)}`] ??= {})[build] ??= []).push(v)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await page.waitForTimeout(600)
  }
  await context.close()
}
for (let i = 0; i < 11; i++)
  for (const [build, origin] of i % 2 ? Object.entries(builds).reverse() : Object.entries(builds))
    await round(build, origin)
for (const [what, by] of Object.entries(got).sort())
  for (const [build, all] of Object.entries(by)) {
    const s = [...all].sort((a, b) => a - b)
    console.log(
      `MEASURED ${what} ${build.padEnd(7)} median ${s[Math.floor(s.length / 2)].toFixed(0).padStart(4)} ms  (${s.map((x) => x.toFixed(0)).join(' ')})`,
    )
  }
await browser.close()
