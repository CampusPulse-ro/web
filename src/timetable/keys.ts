import { useEffect, useRef } from 'react'

/**
 * Keyboard shortcuts on a page (←/→ to step, T for today), while the focus is on that page: not in a
 * panel beside it, nor when nothing has the focus. A letter only on one of the page's controls (a
 * class, "Next week"): dictation types letters wherever the focus happens to be, like the title a page
 * starts on (WCAG 2.1.4). Ignored while typing, inside a radio group (the arrows move the choice
 * there), with a modifier held, or while a dialog is open.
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
      const at = document.activeElement
      if (!at || !document.getElementById('main')?.contains(at)) return
      if (event.key.length === 1 && !at.matches('a, button')) return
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
