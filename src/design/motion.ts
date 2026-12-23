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

/** Things as big as a panel or a page: quicker than the springs above, no overshoot (it would cut
 * into what is at the edge), and over when it looks over (the last pixel isn't waited for). */
export const PANEL_FLIGHT = {
  type: 'spring',
  stiffness: 620,
  damping: 2 * 0.92 * Math.sqrt(620),
  mass: 1,
  restDelta: 0.5,
  restSpeed: 20,
} as const satisfies Transition

/** A row, or a group of them, that comes or goes because of what the student did: `variants` for an
 * element in an `AnimatePresence`. Its height opens or closes as it fades; under reduced motion
 * (`still`) and without a reason to move it is there, or gone, at once. */
export const unfold = (still: boolean) =>
  still
    ? {}
    : {
        initial: 'closed',
        animate: 'open',
        exit: 'closed',
        variants: {
          closed: { height: 0, opacity: 0, overflow: 'hidden' },
          open: { height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } },
        },
        transition: springs.effectsSlow,
      }

/** For things that only fade. */
export const fade: Transition = { duration: 0.15, ease: [0.2, 0, 0, 1] }

/** The springs as CSS easing strings, for animations that take one (WAAPI: NumberFlow, menus, the
 * page's glide beside a docking panel). */
export const easing = {
  /** `PANEL_FLIGHT`, sampled over the time it takes to land. */
  panelFlight: {
    ms: 340,
    curve:
      'linear(0, 0.05, 0.162, 0.297, 0.431, 0.553, 0.657, 0.742, 0.81, 0.863, 0.903, 0.933, 0.954, 0.97, 0.98, 0.988, 0.993, 0.996, 0.998, 0.999, 1)',
  },
  spatialDefault:
    'linear(0, 0.05, 0.16, 0.296, 0.435, 0.565, 0.681, 0.774, 0.848, 0.904, 0.945, 0.974, 0.993, 1.005, 1.011, 1.014, 1.014, 1.013, 1.012, 1.01, 1.008, 1.006, 1.004, 1.003, 1)',
} as const
