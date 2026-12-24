/* Takes Campus Virtual's answer to a connect, so that it never becomes a page the browser remembers.
 *
 * The browser opens the answer on /campus-virtual/callback#u=…, with the student's access in it. As a page of
 * its own it would stay in the browser's history, where the next one at that computer could open it, whatever
 * the page then does to its address. So this worker answers instead (src/campusVirtual/answerWorker.ts):
 *
 * - The page that asked is still there (nothing was shown in between): it gets the answer, and the browser
 *   gets "nothing to show" (204). It stays on that page, and its history has nothing.
 * - The student had to sign in, so that page is gone: on to a page without the answer in its address, which
 *   asks for it here. A redirect isn't shown in the history. That page is outside this worker's folder, so
 *   that the app's own worker has it as any other (its updates, and what it keeps for offline).
 *
 * A worker of its own and not a part of /sw.js: it has nothing to download, so it is there the moment a
 * connect starts, also in a browser that opened the app for the first time. It only sees this one address. */
const CALLBACK = '/campus-virtual/callback'
/** Where an answer is kept for (`keptPath` in src/campusVirtual/launch.ts). The fragment is there because the
 * browser would add the one with the answer to an address that has none. */
const KEPT = '/campus-virtual-answer#kept'
/** For how long: a slow connection may need a while to open that page. */
const KEPT_FOR_MS = 60_000
/** `{ hash, forget }`: an answer nobody has asked for yet. */
let kept = null

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('message', (event) => {
  if (event.data !== 'kept') return
  event.ports[0].postMessage(kept?.hash ?? null)
  kept?.forget()
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.mode === 'navigate' && url.pathname === CALLBACK && url.hash.startsWith('#u='))
    event.respondWith(take(event, url.hash))
})

async function take(event, hash) {
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const isTaken = (await Promise.all(pages.map((page) => offer(page, hash)))).includes(true)
  if (isTaken) return new Response(null, { status: 204 })
  // The browser may stop a worker that has nothing to do: not while it keeps an answer.
  event.waitUntil(keep(hash))
  return new Response(null, { status: 302, headers: { Location: KEPT } })
}

/** Keeps the answer until it is asked for, or its time is over. */
function keep(hash) {
  return new Promise((resolve) => {
    const mine = {
      hash,
      forget() {
        if (kept === mine) kept = null
        resolve()
      },
    }
    kept = mine
    setTimeout(mine.forget, KEPT_FOR_MS)
  })
}

/** Whether the answer is to what this page asked. */
function offer(page, hash) {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = ({ data }) => resolve(data)
    setTimeout(resolve, 1000, false)
    page.postMessage({ type: 'campus-virtual-answer', hash }, [port2])
  })
}
