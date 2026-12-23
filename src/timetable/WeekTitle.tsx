import { animate, m } from 'motion/react'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useReducedMotion } from '../design/media'
import { springs } from '../design/motion'

type Part = 'title' | 'range'

type Departure = { element: HTMLElement; text: string; rect: DOMRect; at: number }

/**
 * Where each part stood on the pages just left, newest last, for the next page's to fly from.
 * Kept, not taken, on read: StrictMode mounts the arriving part twice, and its first unmount
 * records a departure of its own (skipped by `element`).
 */
const departed = new Map<Part, Departure[]>()

/**
 * The week's title and date range move with the calendar between Today's week pane and the Week
 * page (#104), on D's spatial spring, from one place and size to the other and back. A copy flies
 * over the page (the real one waits hidden in its place), so neither the app bar nor Today's
 * scrolling pane clips it on the way. Only the same words fly: a title that differs between the
 * two (Today's "This week" when the semester has no week number) just appears. `moving` off (the
 * phone, where nothing moves between pages): plain text. With reduced motion they fade in.
 */
export function WeekTitlePart({
  part,
  text,
  moving,
}: {
  part: Part
  text: string
  moving: boolean
}) {
  const reduced = useReducedMotion()
  const ref = useRef<HTMLSpanElement>(null)
  // The words as they are when the page leaves (the effect below only re-runs on `moving`).
  const words = useRef(text)
  useLayoutEffect(() => {
    words.current = text
  }, [text])

  useLayoutEffect(() => {
    const element = ref.current
    if (!moving || !element) return
    const leave = () =>
      departed.set(part, [
        ...(departed.get(part) ?? []).slice(-2),
        {
          element,
          text: words.current,
          rect: element.getBoundingClientRect(),
          at: performance.now(),
        },
      ])
    const from = (departed.get(part) ?? []).findLast((record) => record.element !== element)
    const to = element.getBoundingClientRect()
    // From the page just left (the calendar moves in the same commit), with the same words.
    if (
      reduced ||
      !from ||
      from.text !== words.current ||
      performance.now() - from.at > 1000 ||
      !from.rect.width ||
      !to.width
    )
      return leave

    const style = getComputedStyle(element)
    const copy = document.createElement('span')
    copy.textContent = words.current
    copy.setAttribute('aria-hidden', 'true')
    Object.assign(copy.style, {
      position: 'fixed',
      left: `${to.left}px`,
      top: `${to.top}px`,
      width: `${to.width}px`,
      height: `${to.height}px`,
      margin: '0',
      font: style.font,
      fontFeatureSettings: style.fontFeatureSettings,
      fontVariantNumeric: style.fontVariantNumeric,
      letterSpacing: style.letterSpacing,
      color: style.color,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      transformOrigin: '0 0',
      pointerEvents: 'none',
      zIndex: '25',
    })
    document.body.append(copy)
    element.style.visibility = 'hidden'
    // One scale for both axes (the words keep their shape), centred on where they were.
    const scale = from.rect.width / to.width
    const flight = animate(
      copy,
      {
        x: [from.rect.left - to.left, 0],
        y: [from.rect.top - to.top + (from.rect.height - to.height * scale) / 2, 0],
        scale: [scale, 1],
      },
      springs.spatialDefault,
    )
    let landed = false
    const land = () => {
      if (landed) return
      landed = true
      flight.stop()
      copy.remove()
      element.style.visibility = ''
    }
    void flight.then(land)
    return () => {
      land()
      leave()
    }
  }, [moving, part, reduced])

  if (!moving) return <>{text}</>
  return (
    <m.span
      ref={ref}
      className="inline-block max-w-full truncate align-bottom"
      initial={reduced ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={springs.effectsDefault}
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
  moving,
  children,
  className,
}: {
  moving: boolean
  children: ReactNode
  className?: string
}) {
  if (!moving) return <div className={className}>{children}</div>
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
