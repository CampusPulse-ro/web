import { useEffect, useRef, useState, type ReactNode } from 'react'

const durationMs = 250

/**
 * Shows or hides its content by opening or closing its height while fading it, instead of
 * popping it in or out: it fills in after it mounts and stays in the page until it has closed.
 * While closing it is `inert`, so nothing in it keeps focus. With reduced motion it appears and
 * goes at once.
 *
 * In a flex or grid column with a gap, pass `closedClassName` a negative top margin of that gap
 * (`-mt-8` for `gap-8`): closed, it then takes no room at all, so going away ends without a jump.
 */
export function Reveal({
  show,
  fold = false,
  closedClassName = '',
  children,
}: {
  show: boolean
  /** Something the student folds: open when the page comes, it is there from the start. */
  fold?: boolean
  closedClassName?: string
  children: ReactNode
}) {
  // In the page (closing included), and opened out.
  const [present, setPresent] = useState(show)
  const [open, setOpen] = useState(show && fold)
  const ref = useRef<HTMLDivElement>(null)

  // Asked to show while gone (or while closing): back in the page; the effect below opens it.
  if (show && !present) setPresent(true)

  useEffect(() => {
    if (!present) return
    if (show) {
      // Lay it out closed first, or the browser has nothing to animate from.
      ref.current?.getBoundingClientRect()
      const frame = requestAnimationFrame(() => setOpen(true))
      return () => cancelAnimationFrame(frame)
    }
    const instant = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(
      () => {
        setPresent(false)
        setOpen(false)
      },
      instant ? 0 : durationMs,
    )
    return () => window.clearTimeout(timer)
  }, [show, present])

  if (!present) return null
  // Closing starts at once; shown again before it has gone, it opens back from where it is.
  const expanded = open && show
  return (
    <div
      ref={ref}
      inert={!show}
      className={`grid transition-[grid-template-rows,opacity,margin-top] duration-250 ease-effects-default motion-reduce:transition-none ${
        expanded ? 'grid-rows-[1fr] opacity-100' : `grid-rows-[0fr] opacity-0 ${closedClassName}`
      }`}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}
