import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useViewerZoom } from '../zoom'

const STEPS = [1, 1.5, 2, 3, 4]

/**
 * An image (`courses-ux/04` §4.1): fitted to the canvas; double-click (or double-tap) for 2×,
 * the file's top bar, Ctrl + / − and Ctrl + wheel to zoom (#179), drag to move around. The file
 * name is its text alternative.
 */
export function ImageView({ src, name }: { src: string; name: string }) {
  const [zoom, setZoom] = useState(1)
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null)

  const step = (direction: 1 | -1) =>
    setZoom((value) => {
      const index = STEPS.findIndex((s) => s >= value)
      return STEPS[
        Math.max(0, Math.min(STEPS.length - 1, (index < 0 ? STEPS.length - 1 : index) + direction))
      ]
    })
  useViewerZoom({ zoomIn: () => step(1), zoomOut: () => step(-1), reset: () => setZoom(1) })
  const onPointerDown = (event: ReactPointerEvent) => {
    if (zoom === 1 || !box.current) return
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      left: box.current.scrollLeft,
      top: box.current.scrollTop,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: ReactPointerEvent) => {
    const start = drag.current
    if (!start || !box.current) return
    box.current.scrollLeft = start.left - (event.clientX - start.x)
    box.current.scrollTop = start.top - (event.clientY - start.y)
  }

  return (
    <div className="relative h-full">
      <div
        ref={box}
        className={`absolute inset-0 overflow-auto ${zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
        onDoubleClick={() => setZoom((value) => (value === 1 ? 2 : 1))}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
      >
        <div
          className="flex min-h-full min-w-full items-center justify-center p-4"
          style={zoom > 1 ? { width: `${zoom * 100}%`, height: `${zoom * 100}%` } : undefined}
        >
          <img
            src={src}
            alt={name}
            draggable={false}
            className="max-h-full max-w-full object-contain select-none"
            style={zoom > 1 ? { width: '100%', height: '100%' } : undefined}
          />
        </div>
      </div>
    </div>
  )
}
