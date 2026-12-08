/**
 * The app as an installed, offline-capable web app (`/sw.js`, built from `serviceWorker.js`), and
 * how a new version reaches an open tab without ever leaving it on a broken mix of two builds.
 *
 * - The service worker is registered after the page has loaded (it then downloads the whole app
 *   in the background, so it never competes with the first screen). Built apps only.
 * - A new build installs in the background and waits. `onUpdate` hears it once it's ready, with
 *   `apply`: it tells the new build to take over and reloads the page when it has.
 * - The browser looks for a new build on its own when pages load; an open tab also asks every hour
 *   and when it comes back to the foreground.
 * - A part of the app that fails to load (the server has a newer build, this tab's older part is
 *   gone) is the same news: `onUpdate`, and the reload brings the new build.
 */
export function watchForUpdates(onUpdate: (apply: () => void) => void): () => void {
  const stops: (() => void)[] = []
  let stopped = false
  const stop = () => {
    stopped = true
    stops.forEach((s) => s())
  }

  // A lazy part of an older build is gone from the server (Vite's preload error).
  const onPreloadError = (event: Event) => {
    event.preventDefault()
    onUpdate(() => window.location.reload())
  }
  window.addEventListener('vite:preloadError', onPreloadError)
  stops.push(() => window.removeEventListener('vite:preloadError', onPreloadError))

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return stop

  let reloading = false
  const onControllerChange = () => {
    if (reloading) return
    reloading = true
    window.location.reload()
  }

  const offer = (waiting: ServiceWorker) =>
    onUpdate(() => {
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)
      waiting.postMessage({ type: 'SKIP_WAITING' })
    })

  const start = async () => {
    const registration = await navigator.serviceWorker.register('/sw.js').catch(() => null)
    if (!registration || stopped) return
    // A first install isn't news: only a new build replacing a running one is offered.
    if (registration.waiting && navigator.serviceWorker.controller) offer(registration.waiting)
    const onFound = () => {
      const installing = registration.installing
      installing?.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller)
          offer(installing)
      })
    }
    registration.addEventListener('updatefound', onFound)
    stops.push(() => registration.removeEventListener('updatefound', onFound))
    const check = () => void registration.update().catch(() => undefined)
    const timer = window.setInterval(check, 60 * 60_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVisible)
    stops.push(() => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    })
  }

  if (document.readyState === 'complete') void start()
  else {
    const onLoad = () => void start()
    window.addEventListener('load', onLoad, { once: true })
    stops.push(() => window.removeEventListener('load', onLoad))
  }
  return stop
}
