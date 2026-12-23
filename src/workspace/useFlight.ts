import {
  animate,
  useMotionValue,
  useTransform,
  type MotionValue,
  type ValueAnimationTransition,
} from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { PANEL_FLIGHT } from '../design/motion'
import { titleBetween, type TitleMark } from './flight'

/**
 * One number for a whole flight: 0 where it starts (a row, a class in the calendar), 1 in its
 * place. The box, its colour and corners, the title and what fades on it are all read from it, so
 * they can't run apart, whatever the browser does in between (#207).
 */
export function useFlight(start: 0 | 1) {
  const progress = useMotionValue<number>(start)
  const flight = useRef<{ stop: () => void } | null>(null)
  const fly = useCallback(
    (to: 0 | 1, landed: () => void) => {
      flight.current?.stop()
      flight.current = animate(progress, to, {
        ...PANEL_FLIGHT,
        // Of a whole flight: about a pixel.
        restDelta: 0.002,
        restSpeed: 0.05,
        onComplete: landed,
      })
    },
    [progress],
  )
  useEffect(() => () => flight.current?.stop(), [])
  return { progress, fly }
}

/** Moves `value` to `target` each time that changes, while `on`. */
export function useGlide(
  value: MotionValue<number>,
  target: number,
  transition: ValueAnimationTransition<number>,
  on = true,
) {
  const latest = useRef(transition)
  useLayoutEffect(() => {
    latest.current = transition
  })
  useLayoutEffect(() => {
    if (!on) return
    if (value.get() === target) {
      latest.current.onComplete?.()
      return
    }
    const glide = animate(value, target, latest.current)
    return () => glide.stop()
  }, [value, target, on])
}

/**
 * The style of a title drawn at `to` on its way from `from` (at 0) to its place (at 1). `rise`:
 * what is around it moves with it, so only the rest is its own. Without `from` it is in its place.
 */
export function useTitleStyle(
  progress: MotionValue<number>,
  from: TitleMark | null,
  to: TitleMark,
  rise = false,
) {
  const now = (p: number) => titleBetween(from ?? to, to, p)
  return {
    x: useTransform(progress, (p) => now(p).x),
    y: useTransform(progress, (p) =>
      from && rise ? now(p).y - (from.y - to.y) * (1 - p) : now(p).y,
    ),
    scale: useTransform(progress, (p) => now(p).scale),
    letterSpacing: useTransform(progress, (p) => now(p).letterSpacing),
    lineHeight: useTransform(progress, (p) => now(p).lineHeight),
    fontWeight: useTransform(progress, (p) => now(p).fontWeight),
    color: useTransform(progress, (p) => now(p).color),
  }
}
