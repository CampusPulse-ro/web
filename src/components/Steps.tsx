import { AnimatePresence, m } from 'motion/react'
import type { ReactNode } from 'react'
import { springs } from '../design/motion'

/**
 * One step of a flow at a time (sign-in: the choice, the email, the code). The next step slides
 * in from the right and the previous one leaves to the left; going back runs the other way.
 * Under reduced motion they only cross-fade.
 */
export function Steps({
  step,
  direction,
  children,
}: {
  /** Changes when the step does. */
  step: string
  /** 1 forwards, -1 back. */
  direction: 1 | -1
  children: ReactNode
}) {
  return (
    // Clipped so a step slides in from the side, a little wider than the content so a focus ring
    // at its edge (the last button of a row) isn't cut off.
    <div className="relative -mx-2 overflow-x-clip px-2">
      <AnimatePresence mode="popLayout" initial={false} custom={direction}>
        <m.div
          key={step}
          custom={direction}
          variants={{
            enter: (d: number) => ({ x: d * 40, opacity: 0 }),
            center: { x: 0, opacity: 1 },
            exit: (d: number) => ({ x: d * -40, opacity: 0 }),
          }}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ x: springs.spatialDefault, opacity: springs.effectsDefault }}
        >
          {children}
        </m.div>
      </AnimatePresence>
    </div>
  )
}
