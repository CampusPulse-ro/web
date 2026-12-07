import { useSyncExternalStore } from 'react'

let cached = { w: 0, h: 0 }

function read() {
  const w = window.innerWidth
  const h = window.innerHeight
  if (w !== cached.w || h !== cached.h) cached = { w, h }
  return cached
}

function subscribe(onChange: () => void) {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

/** The window's size in CSS px; re-renders on resize. */
export function useViewport(): { w: number; h: number } {
  return useSyncExternalStore(subscribe, read, () => ({ w: 1440, h: 900 }))
}

/** How much of the layout viewport the on-screen keyboard covers (px), from the visual viewport. */
function readKeyboard() {
  const visual = window.visualViewport
  if (!visual) return 0
  return Math.max(0, Math.round(window.innerHeight - visual.height - visual.offsetTop))
}

function subscribeKeyboard(onChange: () => void) {
  const visual = window.visualViewport
  visual?.addEventListener('resize', onChange)
  visual?.addEventListener('scroll', onChange)
  window.addEventListener('resize', onChange)
  return () => {
    visual?.removeEventListener('resize', onChange)
    visual?.removeEventListener('scroll', onChange)
    window.removeEventListener('resize', onChange)
  }
}

/**
 * The on-screen keyboard's height over the page, for screens that must end above it (#101): 0
 * where the browser shrinks the layout viewport itself (Chrome on Android, with
 * `interactive-widget=resizes-content` in index.html), the covered part where only the visual
 * viewport shrinks (Safari on iOS).
 */
export function useKeyboardInset(): number {
  return useSyncExternalStore(subscribeKeyboard, readKeyboard, () => 0)
}
