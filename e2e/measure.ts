// @ts-nocheck
// Temporary: how long another day (Today) and another week (Week) take to show, on two builds in turn, CPU slowed 4x.
import { chromium } from '@playwright/test'
import * as data from './data.ts'
import { MadeUpApi } from './app.ts'

const builds = { main: 'http://localhost:4181', branch: 'http://localhost:4182' }
const API = 'https://campuspulse-api-stage.thorsp.net'
const browser = await chromium.launch({ channel: 'chrome' })
const times: Record<string, number[]> = {}

// A full timetable: four classes a day, six subjects, every week.
const one = data.timetable('2026-12-15', '2026-12-15').occurrences[0]
const subjects = ['DSA', 'STQ', 'HCI', 'WP', 'PM', 'DE']
const kinds = ['course', 'lab', 'seminar', 'project'] as const
const day = 86_400_000
const occurrences = Array.from(
  { length: 70 },
  (_, i) => new Date(Date.parse('2026-11-02') + i * day),
)
  .filter((d) => d.getUTCDay() > 0 && d.getUTCDay() < 6)
  .flatMap((d) =>
    [8, 10, 12, 16].map((hour, i) => {
      const short = subjects[(d.getUTCDay() + i) % 6]
      const two = (n: number) => String(n).padStart(2, '0')
      return {
        ...one,
        date: d.toISOString().slice(0, 10),
        startsAt: `${two(hour)}:00:00`,
        endsAt: `${two(hour + 2)}:00:00`,
        shortName: short,
        subject: `Subject ${short}`,
        subjectId: `s-${short}`,
        campusVirtualUrl: null,
        kinds: [kinds[i]],
        room: `A10${i}`,
        slotId: `${d.getTime()}-${i}`,
      }
    }),
  )

async function measure(build: string, origin: string) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  const api = new MadeUpApi()
  await page.clock.setFixedTime(data.NOW)
  await page.route(`${API}/**`, (route) => {
    const url = new URL(route.request().url())
    if (url.pathname !== '/me/timetable') return api.answer(route)
    const [from, to] = [url.searchParams.get('from') ?? '', url.searchParams.get('to') ?? '']
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: {
        ...data.timetable(from, to),
        occurrences: occurrences.filter((o) => o.date >= from && o.date <= to),
      },
    })
  })
  await page.addInitScript(`localStorage.setItem('campuspulse.session', ${JSON.stringify(JSON.stringify({ refreshToken: 'made-up', userId: data.me.id }))})
    window.watch = () => new Promise((done) => {
      const title = () => document.querySelector('h1')?.textContent
      const before = title()
      let pressed = 0
      addEventListener('click', (e) => { pressed = e.timeStamp }, { capture: true, once: true })
      let last = performance.now(), longest = 0, shown = 0
      const look = () => {
        const now = performance.now()
        if (pressed) longest = Math.max(longest, now - last)
        last = now
        if (!shown && title() !== before) shown = now
        if (shown && now - shown > 700) done({ shown: shown - pressed, longest })
        else requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    })`)
  const cdp = await context.newCDPSession(page)
  const step = async (name: string, button: string) => {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    const seen = page.evaluate('window.watch()') as Promise<{ shown: number; longest: number }>
    await page.getByRole('button', { name: button }).first().click()
    const { shown, longest } = await seen
    ;(times[`${name.padEnd(9)} shown   ${build}`] ??= []).push(shown)
    ;(times[`${name.padEnd(9)} longest ${build}`] ??= []).push(longest)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await page.waitForTimeout(500)
  }
  await page.goto(origin + '/today')
  await page.getByText('A100').first().waitFor()
  await page.waitForTimeout(3500)
  const nav = async (name: string, link: string) => {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    const seen = page.evaluate('window.watch()') as Promise<{ shown: number; longest: number }>
    await page.locator('.cp-rail a', { hasText: link }).first().click()
    const { shown, longest } = await seen
    ;(times[`${name.padEnd(17)} shown   ${build}`] ??= []).push(shown)
    ;(times[`${name.padEnd(17)} longest ${build}`] ??= []).push(longest)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await page.waitForTimeout(700)
  }
  void step
  await nav('today-week', 'Week')
  await nav('week-today', 'Today')
  await context.close()
}
for (let i = 0; i < 25; i++)
  for (const [build, origin] of i % 2 ? Object.entries(builds).reverse() : Object.entries(builds))
    await measure(build, origin)
for (const [name, all] of Object.entries(times).sort()) {
  const sorted = [...all].sort((a, b) => a - b)
  console.log(
    `MEASURED ${name.padEnd(34)} median ${Math.round(sorted[Math.floor(sorted.length / 2)])} ms  (${sorted.map((x) => Math.round(x)).join(' ')})`,
  )
}
await browser.close()
