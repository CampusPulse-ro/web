import { useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '../../components/IconButton'

const STEPS = [1, 1.5, 2, 3, 4]

/**
 * An image (`courses-ux/04` §4.1): fitted to the canvas; double-click (or double-tap) for 2×,
 * Ctrl + wheel or the buttons to zoom, drag to move around. The file name is its text alternative.
 */
export function ImageView({ src, name }: { src: string; name: string }) {
  const { t } = useTranslation()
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
  const onWheel = (event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return
    event.preventDefault()
    step(event.deltaY < 0 ? 1 : -1)
  }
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
        onWheel={onWheel}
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
      <div className="absolute right-3 bottom-3 flex gap-1 rounded-full bg-surface-container-high p-1 shadow-elevation-2">
        <IconButton icon="zoomOut" label={t('file.zoomOut')} onClick={() => step(-1)} />
        <IconButton icon="zoomIn" label={t('file.zoomIn')} onClick={() => step(1)} />
      </div>
    </div>
  )
}
