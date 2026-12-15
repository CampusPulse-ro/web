import { createContext, useContext, useEffect, useRef, useState } from 'react'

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

const STEPS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]

/** The next step up or down from `value` (a CSS zoom factor). */
export function stepZoom(value: number, direction: 1 | -1): number {
  if (direction > 0) return STEPS.find((step) => step > value + 0.001) ?? STEPS.at(-1)!
  return [...STEPS].reverse().find((step) => step < value - 0.001) ?? STEPS[0]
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
