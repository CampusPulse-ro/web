/**
 * Getting the app back when a part of it didn't load (#139): a file of another build after a
 * deploy, a 404, an HTML page where a script should be. `index.html`'s startup watchdog defines
 * the Reload (`window.__cpBoot`) before anything else loads, so the same one works whether the app
 * never started or a page failed later; this module is the app's side of it. Kept free of React
 * and of the API, so the entry chunk stays small.
 */

interface BootWatchdog {
  /** The start failed; `url` is the file that didn't load, when known. */
  fail: (url?: string) => void
  /** Nothing will be drawn on purpose (Microsoft's sign-in answer handled by its bridge). */
  disarm: () => void
  /** Reload past wrong copies: the service worker and its caches go, `urls` are fetched again
   * past the browser's cache, then the page reloads. */
  reload: (urls?: string[]) => void
}

declare global {
  interface Window {
    __cpBoot?: BootWatchdog
  }
}

/** The watchdog, if the page has one (not in `bun dev`'s tests of single modules). */
export function bootWatchdog(): BootWatchdog | undefined {
  return window.__cpBoot
}

/** The address an import error names ("Failed to fetch dynamically imported module: https://…"
 * in Chrome, "error loading dynamically imported module: https://…" in Firefox); Safari names none. */
export function failedUrl(error: unknown): string | undefined {
  const message = error instanceof Error ? error.message : String(error)
  return /https?:\/\/\S+/.exec(message)?.[0]
}

/** Whether an error is a part of the app that didn't load (rather than a bug in it). */
export function isLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return (
    error.name === 'ChunkLoadError' ||
    /dynamically imported module|Importing a module script failed|module script|Unable to preload CSS/i.test(
      error.message,
    )
  )
}

/** Reload the app past whatever may hold a wrong copy (the watchdog's Reload), else plainly. */
export function reloadApp(error?: unknown) {
  const url = error === undefined ? undefined : failedUrl(error)
  const watchdog = bootWatchdog()
  if (watchdog) watchdog.reload(url ? [url] : [])
  else window.location.reload()
}
