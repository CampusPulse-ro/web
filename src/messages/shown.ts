import { useEffect } from 'react'
import type { PanelRef } from '../activities/refs'

/** The conversations on screen now (one may be, in the Messages page and in a panel). */
const shown: PanelRef[] = []

export const isShown = (ref: PanelRef) => shown.includes(ref)

export function useShown(ref: PanelRef, onShow: boolean) {
  useEffect(() => {
    if (!onShow) return
    shown.push(ref)
    return () => void shown.splice(shown.indexOf(ref), 1)
  }, [ref, onShow])
}
