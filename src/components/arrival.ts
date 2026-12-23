/**
 * Takes the keyboard's focus to what has just come up, when the control that led there is gone or
 * switched off: without it, the next Tab starts from the top of the page and a screen reader says
 * nothing. Never from something the student is using elsewhere (`elsewhere` hears of that). After a
 * dialog, once it has closed: until then the page under it can't take the focus.
 */
export function focusArrival(target: () => HTMLElement | null, elsewhere?: () => void) {
  const arrive = () => {
    const active = document.activeElement
    const free = !active || active === document.body || !active.isConnected
    if (free) target()?.focus({ preventScroll: true })
    else if (!target()?.contains(active)) elsewhere?.()
  }
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1)
  if (dialog) dialog.addEventListener('close', arrive, { once: true })
  else arrive()
}

/** Something still on its way (a page's part, a name from Campus Virtual) is waited for this long. */
const WAIT_MS = 5000

/**
 * Focuses the first `selector` in `root` once it is there, unless the student has gone on meanwhile
 * (the focus has moved). Returns what stops the waiting.
 */
export function focusWhenThere(root: HTMLElement, selector: string): () => void {
  const from = document.activeElement
  const take = () => {
    const found = root.querySelector<HTMLElement>(selector)
    if (!found) return false
    if (!found.hasAttribute('tabindex')) found.tabIndex = -1
    found.focus({ preventScroll: true })
    // Not while it is under a maximised panel, which is about to make room.
    return document.activeElement === found
  }
  if (take()) return () => undefined
  const observer = new MutationObserver(() => {
    const active = document.activeElement
    if ((active !== from && active !== document.body) || take()) stop()
  })
  observer.observe(root, { childList: true, subtree: true, attributeFilter: ['inert'] })
  const timer = window.setTimeout(() => observer.disconnect(), WAIT_MS)
  const stop = () => {
    observer.disconnect()
    window.clearTimeout(timer)
  }
  return stop
}

/** The page's title, ready to take the focus when it has to be read out. */
export function pageTitle() {
  const title = document.querySelector<HTMLElement>('#main h1')
  if (title && !title.hasAttribute('tabindex')) title.tabIndex = -1
  return title
}
