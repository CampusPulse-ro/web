import { useSyncExternalStore } from 'react'

/** Whether a media query matches now; re-renders when it changes. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/**
 * M3 window size classes. Compact (up to 640 px) is the phone layout: navigation bar, bottom
 * sheets. Medium gets the navigation rail; expanded (1024 px and up) also gets two panes where a
 * screen has a list and a detail.
 */
export function useWindowClass() {
  const compact = useMedia('(max-width: 640px)')
  const expanded = useMedia('(min-width: 1024px)')
  return { compact, expanded, medium: !compact && !expanded }
}

/** The person asked for less motion: skip movement (the `motion` library does so by itself). */
export function useReducedMotion() {
  return useMedia('(prefers-reduced-motion: reduce)')
}
