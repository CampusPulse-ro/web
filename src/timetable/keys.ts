import { useEffect, useRef } from 'react'

/**
 * Keyboard shortcuts on a page (←/→ to step, T for today). Ignored while typing, inside a radio
 * group (the arrows move the choice there), with a modifier held, or while a dialog is open.
 */
export function useKeys(map: Record<string, () => void>, enabled = true) {
  const latest = useRef(map)
  useEffect(() => {
    latest.current = map
  })
  useEffect(() => {
    if (!enabled) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [role=radiogroup], [contenteditable=true]'))
        return
      if (document.querySelector('dialog[open]')) return
      const action = latest.current[event.key] ?? latest.current[event.key.toLowerCase()]
      if (action) {
        event.preventDefault()
        action()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled])
}
