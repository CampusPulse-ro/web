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
 *   An open tab of the previous build still finds its own files: the previous build's cache stays
 *   (one build back) after the new one takes over.
 * - A new build waits until the app says so (the student taps Reload in its "new version" notice,
 *   src/pwa/updates.ts): an open tab is never switched under the student's feet.
 * - Never an HTML page for a script, a style or a font (#139). While a deploy settles, the hosting
 *   can answer a file of the other build with the app's page (200, text/html); kept, that page
 *   killed every start of the app until the next deploy. A file is kept only when its answer is
 *   what its name says; a kept one that isn't is dropped; and the browser gets a 404, never the page,
 *   when the network has nothing better.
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

/** What a built file's name says it is, by extension: the type its answer must have. */
const TYPES = [
  [/\.(js|mjs)$/, /javascript/],
  [/\.css$/, /css/],
  [/\.woff2?$/, /font|octet-stream/],
  [/\.(png|svg|webp|ico)$/, /image/],
  [/\.(json|webmanifest)$/, /json|manifest/],
]

/** An answer that really is the file asked for: a 2xx of the type its name says, never a page. */
function isFile(response, url) {
  if (!response || !response.ok || response.type === 'opaque') return false
  const type = response.headers.get('content-type') || ''
  const expected = TYPES.find(([name]) => name.test(url.pathname))
  if (expected) return expected[1].test(type)
  return !/text\/html/.test(type)
}

/** A missing built file: a plain 404 the browser doesn't keep (the module or style then fails at
 * once, and the page's own recovery takes over). */
const missing = () =>
  new Response('', {
    status: 404,
    statusText: 'Not Found',
    headers: { 'Cache-Control': 'no-store' },
  })

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const page = await fetch(PAGE, { cache: 'reload' })
      if (!page.ok) throw new Error(`The page answered ${page.status}`)
      // The page of this very build (while a deploy settles it can be the other one's).
      const html = await page.clone().text()
      for (const [, path] of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g))
        if (!ASSETS.includes(path)) throw new Error(`The page is another build's (${path})`)
      // Every file checked before anything is kept; one wrong answer (a deploy still settling)
      // fails the install, and the browser tries again at its next update check.
      const files = await Promise.all(
        ASSETS.map(async (path) => {
          const request = new Request(path, { cache: 'reload' })
          const response = await fetch(request)
          if (!isFile(response, new URL(request.url)))
            throw new Error(
              `${path} answered ${response.status} ${response.headers.get('content-type')}`,
            )
          return [request, response]
        }),
      )
      const cache = await caches.open(SHELL)
      for (const [request, response] of files) await cache.put(request, response)
      await cache.put(PAGE, await plain(page))
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Ours, oldest first (the order they were made in): this build's stays, and the build before
      // it (the newest other one with files in it), for its tabs still open.
      const ours = (await caches.keys()).filter((key) => key.startsWith('campuspulse-app-'))
      let previous = null
      for (const key of ours.filter((k) => k !== SHELL).reverse()) {
        if ((await (await caches.open(key)).keys()).length > 0) {
          previous = key
          break
        }
      }
      for (const key of ours) if (key !== SHELL && key !== previous) await caches.delete(key)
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
  if (url.pathname.startsWith('/assets/')) event.respondWith(builtFile(request, url))
})

/**
 * A built file: this build's copy, else an older build's (an open tab of it), else the network;
 * only ever the real file (`isFile`). A wrong copy is dropped; a wrong network answer is asked for
 * again past the browser's own cache (which may have kept it), then turned into a 404.
 */
async function builtFile(request, url) {
  for (const key of [SHELL, ...(await caches.keys()).filter((k) => k !== SHELL)]) {
    if (!key.startsWith('campuspulse-app-')) continue
    const cache = await caches.open(key)
    // Whatever the hosting's `Vary` says: the name is the content. With `Vary: Origin` (vite preview)
    // the start script, asked for with `crossorigin`, was never found and the app didn't open offline.
    const kept = await cache.match(request, { ignoreVary: true })
    if (!kept) continue
    if (isFile(kept, url)) return kept
    await cache.delete(request, { ignoreVary: true })
  }
  try {
    const answer = await fetch(request)
    if (isFile(answer, url)) return answer
    const again = await fetch(request, { cache: 'reload' })
    return isFile(again, url) ? again : missing()
  } catch {
    return missing()
  }
}
