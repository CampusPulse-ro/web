// @ts-nocheck
// Temporary: does the installed app start with its server gone? One build; then with a newer build waiting; then after taking it.
import { spawn } from 'node:child_process'
import { chromium } from '@playwright/test'
import * as data from './data.ts'
import { MadeUpApi } from './app.ts'

const API = 'https://campuspulse-api-stage.thorsp.net'
const ORIGIN = 'http://localhost:4185'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let server
async function serve(dir) {
  server = spawn(
    'node_modules/.bin/vite',
    ['preview', '--outDir', dir, '--port', '4185', '--strictPort'],
    { stdio: 'ignore', detached: true },
  )
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(ORIGIN)).ok) return
    } catch {}
    await wait(250)
  }
  throw new Error('no server for ' + dir)
}
const stop = async () => {
  process.kill(-server.pid)
  await wait(800)
  let up = true
  try {
    await fetch(ORIGIN)
  } catch {
    up = false
  }
  if (up) throw new Error('still up')
}
const browser = await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
const api = new MadeUpApi()
await context.route(`${API}/**`, (route) => api.answer(route))
const session = JSON.stringify({ refreshToken: 'made-up', userId: data.me.id })
await context.addInitScript(
  `if (location.origin === '${ORIGIN}' && !localStorage.getItem('campuspulse.session')) localStorage.setItem('campuspulse.session', ${JSON.stringify(session)})`,
)
const page = await context.newPage()
await page.clock.setFixedTime(data.NOW)
page.on('requestfailed', (r) => {
  if (r.url().startsWith(ORIGIN))
    console.log('  request failed', r.url().slice(ORIGIN.length), r.failure()?.errorText)
})
page.on('response', (r) => {
  if (r.url().startsWith(ORIGIN) && !r.ok())
    console.log('  answered', r.status(), r.url().slice(ORIGIN.length))
})
const state = () =>
  page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration()
    const caches_ = {}
    for (const k of await caches.keys()) caches_[k] = (await (await caches.open(k)).keys()).length
    return JSON.stringify({
      active: reg?.active?.state,
      waiting: reg?.waiting?.state,
      installing: reg?.installing?.state,
      controlled: !!navigator.serviceWorker.controller,
      caches: caches_,
    })
  })
async function look(label, path) {
  let text
  try {
    await page.goto(ORIGIN + path, { timeout: 20000 })
    await wait(9000)
    text = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 110)
  } catch (e) {
    text = 'NO PAGE: ' + String(e.message).split('\n')[0]
  }
  console.log(`OFFLINE ${label} ${path}: ${text}`)
}
await serve('dist')
await page.goto(ORIGIN + '/today')
await wait(9000)
await page.goto(ORIGIN + '/today')
await wait(4000)
console.log('OFFLINE one build', await state())
await stop()
for (const p of ['/today', '/week', '/courses/3', '/sign-in'])
  await look('one build, server gone', p)
await serve('dist2')
await page.goto(ORIGIN + '/today')
await wait(10000)
console.log('OFFLINE newer build waiting', await state())
await stop()
for (const p of ['/today', '/week']) await look('newer build waiting, server gone', p)
await serve('dist2')
await page.goto(ORIGIN + '/today')
await wait(6000)
await page.evaluate(async () => {
  const r = await navigator.serviceWorker.getRegistration()
  r?.waiting?.postMessage({ type: 'SKIP_WAITING' })
})
await wait(5000)
console.log('OFFLINE newer build taken', await state())
await stop()
for (const p of ['/today', '/week', '/deadlines']) await look('newer build taken, server gone', p)
// The real site, as it is now: its public sign-in page, then the network cut.
const real = await browser.newContext({ viewport: { width: 390, height: 844 } })
const there = await real.newPage()
const STAGING = 'https://staging.campuspulse-web.pages.dev'
await there.goto(STAGING + '/sign-in')
await wait(12000)
await there.goto(STAGING + '/sign-in')
await wait(3000)
console.log(
  'OFFLINE staging',
  await there.evaluate(async () =>
    JSON.stringify({
      controlled: !!navigator.serviceWorker.controller,
      caches: await caches.keys(),
    }),
  ),
)
await real.setOffline(true)
for (const w of real.serviceWorkers())
  console.log(
    'OFFLINE staging worker reaches the network:',
    await w.evaluate(() =>
      fetch('/robots.txt?' + Math.random(), { cache: 'no-store' }).then(
        (r) => 'yes ' + r.status,
        () => 'no',
      ),
    ),
  )
for (const p of ['/sign-in', '/privacy']) {
  let text
  try {
    await there.goto(STAGING + p, { timeout: 20000 })
    await wait(9000)
    text = (await there.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 110)
  } catch (e) {
    text = 'NO PAGE: ' + String(e.message).split('\n')[0]
  }
  console.log(`OFFLINE staging, no network ${p}: ${text}`)
}
await browser.close()
process.exit(0)
