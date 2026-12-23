import { useEffect, useLayoutEffect, useRef, type SyntheticEvent } from 'react'

/**
 * The native `<dialog>` behind every modal surface (`Modal`, the class panel): shown with
 * `showModal()` when the surface mounts (focus trap, Escape, an inert page from the browser),
 * focus moved to `focusTarget()`, and on unmount closed with focus given back to where it was.
 * Escape and an outside close go through `onClose` unless `busy`. Spread `dialogProps` on the
 * `<dialog>`.
 */
export function useModalDialog({
  onClose,
  busy = false,
  focusTarget,
  focusAfter,
}: {
  onClose: () => void
  busy?: boolean
  /** Where focus goes on opening; the dialog's first control when it gives nothing. */
  focusTarget: () => HTMLElement | null | undefined
  /** Where focus goes on closing; back to what opened it when this gives nothing. */
  focusAfter?: () => HTMLElement | null | undefined
}) {
  const ref = useRef<HTMLDialogElement>(null)
  // The latest props, for the native events and the cleanup below.
  const latest = useRef({ onClose, busy, focusTarget, focusAfter })
  useEffect(() => {
    latest.current = { onClose, busy, focusTarget, focusAfter }
  })
  // Set while the surface closes its own dialog (after its exit animation).
  const leaving = useRef(false)

  const close = () => {
    if (!latest.current.busy) latest.current.onClose()
  }

  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (!dialog.open) dialog.showModal()
    latest.current.focusTarget()?.focus({ preventScroll: true })
    return () => {
      leaving.current = true
      if (dialog.open) dialog.close()
      // The browser gives focus back on close, but not when the focused control was removed
      // first (the content changes as a flow moves on), so this does it then.
      const active = document.activeElement
      if (opener?.isConnected && (!active || active === document.body || !active.isConnected)) {
        opener.focus({ preventScroll: true })
      }
      latest.current.focusAfter?.()?.focus({ preventScroll: true })
    }
  }, [])

  return {
    close,
    dialogProps: {
      ref,
      className: 'cp-dialog',
      onCancel: (event: SyntheticEvent<HTMLDialogElement>) => {
        event.preventDefault() // the parent closes it, so its `open` stays the truth
        close()
      },
      onClose: () => {
        // The browser closed it on its own (a second Escape while busy can't be stopped):
        // tell the parent, so its `open` and the dialog agree again.
        if (!leaving.current) latest.current.onClose()
      },
    },
  }
}
