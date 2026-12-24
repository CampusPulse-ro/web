import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { stepZoom } from './zoomSteps'

/** What a viewer that can zoom offers the file viewer around it (its top bar, keys and wheel). */
export interface ZoomControl {
  zoomIn: () => void
  zoomOut: () => void
  /** Back to the starting fit (a document: its width; an image: the canvas). */
  reset: () => void
}

/** Registers a viewer's zoom with the file viewer; answers how to take it back. */
export const ZoomContext = createContext<(control: ZoomControl) => () => void>(() => () => {})

/**
 * Offers this viewer's zoom to the file viewer (#179): the top bar's buttons, Ctrl + / Ctrl − /
 * Ctrl 0 and Ctrl + wheel while the viewer has focus or the pointer is over it.
 */
export function useViewerZoom(control: ZoomControl, enabled = true) {
  const register = useContext(ZoomContext)
  const latest = useRef(control)
  useEffect(() => {
    latest.current = control
  })
  useEffect(() => {
    if (!enabled) return
    return register({
      zoomIn: () => latest.current.zoomIn(),
      zoomOut: () => latest.current.zoomOut(),
      reset: () => latest.current.reset(),
    })
  }, [register, enabled])
}

/** A text-like viewer's zoom (its content's CSS `zoom`), offered to the file viewer. */
export function useCssZoom(): number {
  const [zoom, setZoom] = useState(1)
  useViewerZoom({
    zoomIn: () => setZoom((value) => stepZoom(value, 1)),
    zoomOut: () => setZoom((value) => stepZoom(value, -1)),
    reset: () => setZoom(1),
  })
  return zoom
}
