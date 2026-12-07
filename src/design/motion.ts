/**
 * M3 Expressive motion: springs, not durations. Damping ratio ζ and stiffness k from the M3 spec,
 * turned into the `motion` library's absolute damping (c = 2ζ√k, mass 1). motion.css has the same
 * curves as CSS easings for CSS transitions: change a spring in both places.
 *
 * Spatial springs move things (position, size, shape) and may overshoot a little; effects springs
 * change colour and opacity and never overshoot. `MotionConfig reducedMotion="user"` (App.tsx)
 * turns movement into an instant change under `prefers-reduced-motion`; fades still run.
 */
import type { Transition } from 'motion/react'

function spring(dampingRatio: number, stiffness: number): Transition {
  return { type: 'spring', stiffness, damping: 2 * dampingRatio * Math.sqrt(stiffness), mass: 1 }
}

export const springs = {
  spatialFast: spring(0.6, 800),
  spatialDefault: spring(0.8, 380),
  spatialSlow: spring(0.8, 200),
  effectsFast: spring(1, 3800),
  effectsDefault: spring(1, 1600),
  effectsSlow: spring(1, 800),
} as const

/** For things that only fade. */
export const fade: Transition = { duration: 0.15, ease: [0.2, 0, 0, 1] }
