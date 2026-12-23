import { AnimatePresence, m } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { PANEL_FLIGHT, springs } from '../design/motion'

/**
 * Views side by side that slide the way the selection moves: picking a later option brings the
 * new view in from the right, an earlier one from the left. Every view keeps its own spring, so
 * toggling fast turns the motion around mid-way. Reduced motion: a fade. Pair it with a
 * `Segmented` whose options are in the same order as `pages`.
 *
 * A view is drawn the first time it's picked, then kept: a page opens with the one view it shows,
 * not every view it could (#131).
 */
export function Pager({ index, pages }: { index: number; pages: ReactNode[] }) {
  const [shown, setShown] = useState(() => new Set([index]))
  // The view picked before the current one: where a view drawn now comes in from.
  const [current, setCurrent] = useState(index)
  const [previous, setPrevious] = useState(index)
  if (index !== current) {
    setPrevious(current)
    setCurrent(index)
    if (!shown.has(index)) setShown(new Set(shown).add(index))
  }
  return (
    <div className="relative overflow-x-clip">
      {/* A presence of its own: the view shown first doesn't animate in, one drawn later does,
          also inside a page that came in without animating (`initial={false}` further up). */}
      <AnimatePresence initial={false}>
        {pages.map((page, i) => {
          const active = i === index
          if (!active && !shown.has(i)) return null
          return (
            <m.div
              key={i}
              className={active ? 'relative' : 'absolute inset-x-0 top-0'}
              initial={{ x: `${(i - previous) * 100}%`, opacity: 0 }}
              animate={{ x: `${(i - index) * 100}%`, opacity: active ? 1 : 0 }}
              transition={{ x: PANEL_FLIGHT, opacity: springs.effectsDefault }}
              aria-hidden={!active}
              inert={!active}
              style={{ pointerEvents: active ? 'auto' : 'none' }}
            >
              {page}
            </m.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
