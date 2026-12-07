import { m } from 'motion/react'
import type { ReactNode } from 'react'

/**
 * M3's list-detail layout for expanded windows: a plain pane (`side`) and a contained card pane
 * beside it, each scrolling on its own under its own top app bar. Pages use it only when the
 * window is expanded (`useWindowClass`); narrower, they show one pane and the page scrolls.
 * `layoutScroll` lets an element moving between pages (the week's calendar) be measured right
 * inside a scrolled pane.
 */
export function TwoPanes({ side, children }: { side: ReactNode; children: ReactNode }) {
  return (
    <div className="flex gap-6 pr-4">
      <m.div
        layoutScroll
        className="cp-pane--scroll min-w-0 flex-none"
        style={{ width: 'clamp(360px, 32vw, 460px)' }}
      >
        {side}
      </m.div>
      <m.div layoutScroll className="cp-pane--scroll cp-pane--card min-w-0 flex-1">
        {children}
      </m.div>
    </div>
  )
}
