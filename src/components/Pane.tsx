import { m } from 'motion/react'
import type { ReactNode } from 'react'

/**
 * M3's list-detail layout for expanded windows: a plain pane (`side`) and a contained card pane
 * beside it, each scrolling on its own under its own top app bar. Pages use it only when the
 * window is expanded (`useWindowClass`); narrower, they show one pane and the page scrolls.
 * `layoutScroll` lets an element moving between pages (the week's calendar) be measured right
 * inside a scrolled pane.
 *
 * `single`: the side alone, as wide as the page and scrolling with it, in the same tree (#197): a
 * page whose room changes (a panel docking narrows it past two panes) keeps its list as it is,
 * scroll and state, instead of building it again.
 */
export function TwoPanes({
  side,
  children,
  single = false,
}: {
  side: ReactNode
  children?: ReactNode
  single?: boolean
}) {
  return (
    <div className={single ? '' : 'flex gap-6 pr-4'}>
      <m.div
        layoutScroll
        className={single ? '' : 'cp-pane--scroll min-w-0 flex-none'}
        style={{ width: single ? undefined : 'clamp(360px, 32vw, 460px)' }}
      >
        {side}
      </m.div>
      {!single && (
        <m.div layoutScroll className="cp-pane--scroll cp-pane--card min-w-0 flex-1">
          {children}
        </m.div>
      )}
    </div>
  )
}
