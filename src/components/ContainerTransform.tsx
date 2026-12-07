import { m } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { useReducedMotion } from '../design/media'
import { springs } from '../design/motion'
import { takeOrigin } from './origin'

/**
 * M3's container transform for the phone: the tapped element's rectangle grows into the screen it
 * opens while that screen's content fades in. Without a remembered origin (a reload, a link from
 * elsewhere) or under reduced motion, the screen just appears.
 */
export function ContainerTransform({ children }: { children: ReactNode }) {
  const [rect] = useState(takeOrigin)
  const reduced = useReducedMotion()
  if (!rect || reduced) return <>{children}</>
  const from = `inset(${rect.top}px ${window.innerWidth - rect.right}px ${
    window.innerHeight - rect.bottom
  }px ${rect.left}px round 20px)`
  return (
    <m.div
      initial={{ clipPath: from, backgroundColor: 'var(--color-surface-container)' }}
      animate={{
        clipPath: 'inset(0px 0px 0px 0px round 0px)',
        backgroundColor: 'var(--color-surface)',
      }}
      transition={{ clipPath: springs.spatialDefault, backgroundColor: springs.effectsSlow }}
    >
      <m.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ ...springs.effectsDefault, delay: 0.07 }}
      >
        {children}
      </m.div>
    </m.div>
  )
}
