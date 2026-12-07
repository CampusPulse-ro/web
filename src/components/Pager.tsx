import { m } from 'motion/react'
import type { ReactNode } from 'react'
import { springs } from '../design/motion'

/**
 * Views side by side that slide the way the selection moves: picking a later option brings the
 * new view in from the right, an earlier one from the left. Every view keeps its own spring, so
 * toggling fast turns the motion around mid-way. Reduced motion: a fade. Pair it with a
 * `Segmented` whose options are in the same order as `pages`.
 */
export function Pager({ index, pages }: { index: number; pages: ReactNode[] }) {
  return (
    <div className="relative overflow-x-clip">
      {pages.map((page, i) => {
        const active = i === index
        return (
          <m.div
            key={i}
            className={active ? 'relative' : 'absolute inset-x-0 top-0'}
            initial={false}
            animate={{ x: `${(i - index) * 100}%`, opacity: active ? 1 : 0 }}
            transition={{ x: springs.spatialDefault, opacity: springs.effectsDefault }}
            aria-hidden={!active}
            inert={!active}
            style={{ pointerEvents: active ? 'auto' : 'none' }}
          >
            {page}
          </m.div>
        )
      })}
    </div>
  )
}
