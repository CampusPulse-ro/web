// @ts-nocheck
// Temporary (#155, #156): the class sheet's first open at 390, CPU slowed 4x, with one thing changed at a time.
import { chromium, type Page } from '@playwright/test'
import * as data from './data.ts'
import { MadeUpApi } from './app.ts'

const ORIGIN = 'http://localhost:4182'
const API = 'https://campuspulse-api-stage.thorsp.net'
const browser = await chromium.launch({ channel: 'chrome' })
const one = data.timetable('2026-12-15', '2026-12-15').occurrences[0]
const subjects = ['DSA', 'STQ', 'HCI', 'WP', 'PM', 'DE']
const kinds = ['course', 'lab', 'seminar', 'project'] as const
const two = (n: number) => String(n).padStart(2, '0')
const occurrences = Array.from(
  { length: 70 },
  (_, i) => new Date(Date.parse('2026-11-02') + i * 86_400_000),
)
  .filter((d) => d.getUTCDay() > 0 && d.getUTCDay() < 6)
  .flatMap((d) =>
    [8, 10, 12, 16].map((hour, i) => {
      const short = subjects[(d.getUTCDay() + i) % 6]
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
const none = (sel: string) => `${sel} { transition: none !important }`
const css: Record<string, string> = {
  'as it is': '',
  'no transitions': none('*, *::before, *::after'),
  'no layer fades': none('.cp-state::before, .cp-state::after'),
  'no button morphs': none('.cp-btn, .cp-icon-btn'),
}
let sheet = '' // the sheet's own markup, taken from a first load
async function setUp(page: Page) {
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
  await page.addInitScript(
    `localStorage.setItem('campuspulse.session', ${JSON.stringify(JSON.stringify({ refreshToken: 'made-up', userId: data.me.id }))})`,
  )
}
const got: Record<string, Record<string, number[]>> = {}
async function round(name: string) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  await setUp(page)
  await page.goto(ORIGIN + '/week')
  await page.locator('.cp-cell-btn').first().waitFor()
  await page.waitForTimeout(3500)
  if (css[name]) await page.addStyleTag({ content: css[name] })
  const cdp = await context.newCDPSession(page)
  await cdp.send('Performance.enable')
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const read = async () =>
    Object.fromEntries(
      (await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value * 1000]),
    )
  if (name === 'text laid out before') {
    const cost = await page.evaluate((html) => {
      const box = Object.assign(document.createElement('div'), { innerHTML: html })
      box.style.cssText =
        'position:fixed;top:0;left:0;width:390px;visibility:hidden;contain:strict;height:800px'
      document.body.append(box)
      const start = performance.now()
      void box.offsetHeight
      const ms = performance.now() - start
      box.remove()
      return ms
    }, sheet)
    ;((got[name] ??= {})['laying it out before'] ??= []).push(cost)
  }
  await page.waitForTimeout(400)
  for (const open of ['1st open', '2nd open']) {
    const before = await read()
    const frame = page.evaluate(
      () =>
        new Promise<number>((done) => {
          addEventListener(
            'click',
            (e) => {
              const look = () =>
                document.querySelector('dialog[open]')
                  ? requestAnimationFrame(() => done(performance.now() - e.timeStamp))
                  : requestAnimationFrame(look)
              requestAnimationFrame(look)
            },
            { capture: true, once: true },
          )
        }),
    )
    await page.evaluate(() => (document.querySelectorAll('.cp-cell-btn')[1] as HTMLElement).click())
    const shown = await frame
    await page.waitForTimeout(1100)
    const after = await read()
    const add = (k: string, v: number) => ((got[name] ??= {})[`${open} ${k}`] ??= []).push(v)
    add('to the frame', shown)
    add('layout', after.LayoutDuration - before.LayoutDuration)
    add('style', after.RecalcStyleDuration - before.RecalcStyleDuration)
    if (!sheet)
      sheet = await page.evaluate(() => document.querySelector('dialog[open]')?.innerHTML ?? '')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(1300)
  }
  await context.close()
}
await round('as it is')
for (const k of Object.keys(got)) delete got[k]
const names = [...Object.keys(css), 'text laid out before']
for (let i = 0; i < 9; i++)
  for (const name of i % 2 ? [...names].reverse() : names) await round(name)
console.log(`MEASURED sheet markup ${sheet.length}`)
for (const name of names)
  for (const [what, all] of Object.entries(got[name])) {
    const s = [...all].sort((a, b) => a - b)
    console.log(
      `MEASURED ${name.padEnd(22)} ${what.padEnd(22)} median ${s[Math.floor(s.length / 2)].toFixed(0).padStart(4)} ms  (${s.map((x) => x.toFixed(0)).join(' ')})`,
    )
  }
await browser.close()
