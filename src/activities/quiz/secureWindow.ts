import { useEffect, useMemo, useRef, type KeyboardEvent, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useSnackbar } from '../../components/snackbarContext'

/**
 * Moodle's secure window (`mod/quiz/module.js`, `M.mod_quiz.secure_window`) inside a quiz attempt
 * only, as api #119 asks: no context menu, no text selection or dragging, no cut, copy or paste
 * (the keys too: Ctrl/⌘+C, V, X), the page hidden when printed; each refusal says "this is off", as
 * Moodle's "This function has been disabled" does. Typing in the answers works as usual. Switching
 * windows was never stopped by Moodle, so leaving the attempt for elsewhere in the app isn't
 * either. Returns the handlers to spread on the attempt's outermost element (`cp-secure-attempt`
 * in components.css turns selection off but in fields).
 */
export function useSecureWindow(active: boolean) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const lastNotice = useRef(0)

  // Printing shows nothing while a secure attempt is open (components.css).
  useEffect(() => {
    if (!active) return
    document.documentElement.classList.add('cp-secure-print')
    return () => document.documentElement.classList.remove('cp-secure-print')
  }, [active])

  return useMemo(() => {
    if (!active) return {}
    const refuse = (event: SyntheticEvent) => {
      event.preventDefault()
      event.stopPropagation()
      // One notice at a time: a held key or a drag shouldn't stack them.
      const now = Date.now()
      if (now - lastNotice.current < 2500) return
      lastNotice.current = now
      snack(t('quiz.secure.off'))
    }
    // Capture phase: refused before an answer field's own handlers (the essay editor's paste) see it.
    return {
      onContextMenuCapture: refuse,
      onCopyCapture: refuse,
      onCutCapture: refuse,
      onPasteCapture: refuse,
      onDragStartCapture: (event: SyntheticEvent) => {
        // Text and images can't be dragged out; the drag-and-drop questions move by pointer.
        event.preventDefault()
      },
      onDropCapture: (event: SyntheticEvent) => event.preventDefault(),
      onKeyDownCapture: (event: KeyboardEvent) => {
        const key = event.key.toLowerCase()
        if ((event.ctrlKey || event.metaKey) && !event.altKey && ['c', 'v', 'x'].includes(key))
          refuse(event)
      },
    }
  }, [active, snack, t])
}
