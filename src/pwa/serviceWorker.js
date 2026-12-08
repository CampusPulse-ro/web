/* CampusPulse's service worker (built into /sw.js by vite.config.ts, which fills in VERSION and
 * ASSETS). It keeps the app itself, never the student's data:
 *
 * - Install: this build's files (the page, every script and style, fonts, icons) go into a cache of
 *   their own, so the app opens offline and its later parts (the PDF viewer, a panel) load offline
 *   too. The API's answers and Campus Virtual's files are not touched here: the saved data is the
 *   app's own copy (localStorage) and saved files are its Cache Storage (src/files/device.ts).
 * - Pages: the network first, always, so a reload gets the latest build; the kept page only when
 *   there's no network.
 * - Built files (/assets/…, named by their content): from the cache when there, else the network.
 *   An open tab of the previous build still finds its own files until the new build takes over.
 * - A new build waits until the app says so (the student taps Reload in its "new version" notice,
 *   src/pwa/updates.ts): an open tab is never switched under the student's feet. Then the old
 *   build's cache goes.
 */
const VERSION = /* VERSION */ 'dev'
const ASSETS = /* ASSETS */ []
const SHELL = `campuspulse-app-${VERSION}`
/** The page every address of the app is (the hosting answers /index.html with a redirect to /). */
const PAGE = '/'

/**
 * A response the browser takes for a page: one that came through a redirect can't answer a
 * navigation (Chrome refuses it), so it's kept as a plain copy of its body and headers.
 */
async function plain(response) {
  if (!response.redirected) return response
  return new Response(await response.blob(), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  })
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL)
      const page = await fetch(PAGE, { cache: 'reload' })
      if (!page.ok) throw new Error(`The page answered ${page.status}`)
      await cache.put(PAGE, await plain(page))
      await cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })))
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('campuspulse-app-') && key !== SHELL) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  // The API, Campus Virtual and anything else off this site: the browser as usual.
  if (url.origin !== self.location.origin) return
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        // Offline: the kept page, for this very address (its query and hash stay as they are).
        const kept = await caches.open(SHELL).then((cache) => cache.match(PAGE))
        return kept || Response.error()
      }),
    )
    return
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches
        .match(request, { cacheName: SHELL })
        .then((kept) => kept || caches.match(request).then((older) => older || fetch(request))),
    )
  }
})
