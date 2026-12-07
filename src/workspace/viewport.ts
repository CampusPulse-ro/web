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
