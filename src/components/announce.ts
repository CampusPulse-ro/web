/** Longer than any reader needs to pick the words up. */
const GONE_MS = 5000
let timers: number[] = []

/**
 * Has a screen reader say something, politely: for what changes without taking the focus. In the
 * dialog that is open, since the page under it isn't there for a reader.
 */
export function announce(text: string) {
  const host = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body
  document.getElementById('cp-announce')?.remove()
  for (const timer of timers) window.clearTimeout(timer)
  const region = document.createElement('div')
  region.id = 'cp-announce'
  region.className = 'sr-only'
  region.setAttribute('aria-live', 'polite')
  host.append(region)
  // It has to be there before its words are.
  timers = [
    window.setTimeout(() => (region.textContent = text), 100),
    window.setTimeout(() => region.remove(), GONE_MS),
  ]
}
