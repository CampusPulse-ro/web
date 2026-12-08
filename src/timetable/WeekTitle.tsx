import { m } from 'motion/react'
import type { ReactNode } from 'react'
import { useReducedMotion } from '../design/media'
import { springs } from '../design/motion'

/**
 * The week's title and date range as shared elements (#104): between Today's week pane and the
 * Week page they move with the calendar, on D's spatial spring, from one place and size to the
 * other and back. Only the same words move (keyed by `text`): a title that differs between the
 * two (Today's "This week" when the semester has no week number) just appears, rather than
 * stretching one word into another. `moving` off (the phone, where nothing moves between pages):
 * plain text. With reduced motion they fade in instead.
 */
export function WeekTitlePart({
  part,
  text,
  moving,
}: {
  part: 'title' | 'range'
  text: string
  moving: boolean
}) {
  const reduced = useReducedMotion()
  if (!moving) return <>{text}</>
  return (
    <m.span
      // With reduced motion, no shared element: a shared one takes over the last one's look at
      // once and wouldn't fade.
      layoutId={reduced ? undefined : `week-${part}-${text}`}
      // `cp-week-title`: the app bar's heading lets it pass while it flies in (it truncates itself).
      className="cp-week-title inline-block max-w-full truncate align-bottom"
      initial={reduced ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={{ layout: springs.spatialDefault, opacity: springs.effectsDefault }}
    >
      {text}
    </m.span>
  )
}

/**
 * The words after a moved date (Week's ", this week"): they wait where they are, so they fade in
 * as the date lands rather than standing alone while it travels.
 */
export function WeekTitleTail({ moving, children }: { moving: boolean; children?: ReactNode }) {
  if (!moving) return <>{children}</>
  return (
    <m.span
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ ...springs.effectsDefault, delay: 0.28 }}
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
