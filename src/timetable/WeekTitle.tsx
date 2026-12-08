import { m } from 'motion/react'
import type { ReactNode } from 'react'
import { useReducedMotion } from '../design/media'
import { springs } from '../design/motion'

/**
 * The week's title and date range as shared elements (#104): between Today's week pane and the
 * Week page they move with the calendar, on D's spatial spring, from one place and size to the
 * other and back. `moving` off (the phone, where nothing moves between pages): plain text. With
 * reduced motion they fade in instead.
 */
export function WeekTitlePart({
  part,
  moving,
  children,
}: {
  part: 'title' | 'range'
  moving: boolean
  /** Optional: `Trans` puts the translated range in (Week's "7–11 December, this week"). */
  children?: ReactNode
}) {
  const reduced = useReducedMotion()
  if (!moving) return <>{children}</>
  return (
    <m.span
      layoutId={`week-${part}`}
      className="inline-block max-w-full truncate align-bottom"
      initial={reduced ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={{ layout: springs.spatialDefault, opacity: springs.effectsDefault }}
    >
      {children}
    </m.span>
  )
}

/** What comes in beside the moved title (Week's Week / Agenda, Today's hint): a short fade. */
export function WeekTitleCompanion({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <m.div
      className={className}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ ...springs.effectsDefault, delay: 0.08 }}
    >
      {children}
    </m.div>
  )
}
