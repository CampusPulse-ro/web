import { useEffect, useRef, type KeyboardEvent } from 'react'
import type { PanelRef } from '../activities/refs'
import { focusWhenThere } from '../components/arrival'
import { rowSelector } from './flight'

/** The id of the title in the pane beside a list. */
export const PANE_TITLE = 'pane-title'

/** Focus on the row that names `ref` in the page's list. */
function focusRow(ref: PanelRef) {
  const row = document.querySelector<HTMLElement>(`#main ${rowSelector(ref)}`)
  // A row that isn't a button itself (the student's own deadline) has the one that opens it.
  const target = row?.matches('a, button') ? row : row?.querySelector<HTMLElement>('a, button')
  target?.focus()
}

/**
 * A list with its item beside it (Deadlines, Messages): opened with the keyboard, the item's title
 * takes the focus, since the way there leads through the rest of the list; Escape gives it back to the
 * row. With the mouse the focus stays in the list.
 */
export function usePaneFocus(selected: PanelRef | null) {
  const wanted = useRef(false)
  const take = () => {
    const pane = document.querySelector<HTMLElement>('#main [data-activity-frame]')
    return pane ? focusWhenThere(pane, `#${PANE_TITLE}`) : undefined
  }
  useEffect(() => {
    if (!wanted.current) return
    wanted.current = false
    return take()
  }, [selected])

  return {
    /** Call as a row opens `ref`. */
    opening: (ref: PanelRef) => {
      if (!document.activeElement?.matches(':focus-visible')) return
      if (ref === selected) take()
      else wanted.current = true
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'Escape' || event.defaultPrevented || !selected) return
      const target = event.target as HTMLElement
      // A dialog or menu in it handles its own Escape, and a field with text is left first.
      if (target.closest('dialog, [role="menu"]')) return
      event.preventDefault()
      const typing = target.matches('input, textarea, [contenteditable="true"]')
      if (typing) document.getElementById(PANE_TITLE)?.focus()
      else focusRow(selected)
    },
  }
}
