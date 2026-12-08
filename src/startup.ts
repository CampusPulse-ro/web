/**
 * Work that can wait until the first screen is up: after the page's `load`, a short pause (so the
 * first screen's own work and requests go first, on a slow phone too), then the browser's next idle
 * moment. Used for what is fetched ahead of need (other pages, MSAL).
 */
export function afterStartup(run: () => void, pauseMs = 2500) {
  const idle = () =>
    // Safari has no requestIdleCallback.
    typeof window.requestIdleCallback === 'function'
      ? window.requestIdleCallback(run, { timeout: 5000 })
      : setTimeout(run, 500)
  const later = () => setTimeout(idle, pauseMs)
  if (document.readyState === 'complete') later()
  else window.addEventListener('load', later, { once: true })
}
