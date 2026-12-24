import { m } from 'motion/react'
import { useEffect, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react'
import { useReducedMotion } from '../design/media'
import { springs } from '../design/motion'
import { loadingSequence, shapePath, type ShapeName } from '../design/shapes'
import { badgeText } from './badgeText'

/**
 * The signature of the design: a shape (M3 Expressive's shape library) that morphs, and turns a
 * little, when what it stands for changes. `fill` is a colour token as a CSS value
 * (`var(--color-primary)`); the content sits centred on it.
 */
export function ShapeBadge({
  shape,
  size,
  fill,
  turn = 72,
  className,
  style,
  children,
}: {
  shape: ShapeName
  size: number
  fill: string
  /** Degrees the outline turns on each morph. */
  turn?: number
  className?: string
  style?: CSSProperties
  children?: ReactNode
}) {
  const reduced = useReducedMotion()
  const [prev, setPrev] = useState(shape)
  const [rotation, setRotation] = useState(0)
  // A new shape adds a turn, so the morph also rotates (state adjusted while rendering).
  if (prev !== shape) {
    setPrev(shape)
    setRotation((r) => r + turn)
  }
  return (
    <span
      className={`relative grid flex-none place-items-center ${className ?? ''}`}
      style={{ width: size, height: size, ...style }}
    >
      <m.svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        className="absolute inset-0 h-full w-full overflow-visible"
        style={{ color: fill }}
        initial={false}
        animate={{ rotate: reduced ? 0 : rotation }}
        transition={springs.spatialSlow}
      >
        <m.path
          fill="currentColor"
          // Drawn even before the animation features have loaded (LazyMotion in App.tsx).
          d={shapePath(shape)}
          initial={false}
          animate={{ d: shapePath(shape) }}
          transition={reduced ? { duration: 0 } : springs.spatialDefault}
        />
      </m.svg>
      <span className="relative grid place-items-center">{children}</span>
    </span>
  )
}

/** A subject's identity: its colour and its own shape, with the short name inside (`badgeText`). */
export function SubjectAvatar({
  short: name,
  tone,
  shape,
  size = 40,
  past = false,
}: {
  short: string
  /** The subject's colour set, 1 to 8 (`--color-subject-<n>-container`, …). */
  tone: number
  shape: ShapeName
  size?: number
  past?: boolean
}) {
  const short = badgeText(name)
  return (
    <span
      aria-hidden="true"
      className="relative grid flex-none place-items-center"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <path
          d={shapePath(shape)}
          fill={
            past
              ? 'var(--color-surface-container-highest)'
              : `var(--color-subject-${tone}-container)`
          }
        />
      </svg>
      <span
        className="relative font-bold font-narrow"
        style={{
          fontSize: short.length > 3 ? 11 : 12,
          lineHeight: '16px',
          letterSpacing: 0.3,
          color: past
            ? 'var(--color-on-surface-variant)'
            : `var(--color-on-subject-${tone}-container)`,
        }}
      >
        {short}
      </span>
    </span>
  )
}

/**
 * M3 Expressive's loading indicator: the shape library cycling and turning. For waits the person
 * started (a button they pressed, signing in); a first load gets a skeleton instead. `contained`
 * puts it on a primary-container circle; bare, it takes the text colour (inside a button). Under
 * reduced motion it holds one shape.
 */
export function LoadingIndicator({
  size = 48,
  label,
  contained = true,
}: {
  size?: number
  /** Read out by screen readers; leave it out where the surrounding element already says it. */
  label?: string
  contained?: boolean
}) {
  const reduced = useReducedMotion()
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (reduced) return
    const timer = setInterval(() => setStep((value) => value + 1), 650)
    return () => clearInterval(timer)
  }, [reduced])
  const shape = loadingSequence[step % loadingSequence.length]
  const a11y: HTMLAttributes<HTMLSpanElement> = label
    ? { role: 'progressbar', 'aria-label': label }
    : { 'aria-hidden': true }
  if (!contained)
    return (
      <span {...a11y} className="grid flex-none place-items-center">
        <ShapeBadge shape={shape} size={size} fill="currentColor" turn={140} />
      </span>
    )
  return (
    <span
      {...a11y}
      className="grid flex-none place-items-center rounded-full bg-primary-container"
      style={{ width: size, height: size }}
    >
      <ShapeBadge
        shape={shape}
        size={Math.round(size * 0.66)}
        fill="var(--color-on-primary-container)"
        turn={140}
      />
    </span>
  )
}
