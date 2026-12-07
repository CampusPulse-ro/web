import type { ReactNode } from 'react'

/**
 * M3's list-detail layout for expanded windows: a plain pane (`side`) and a contained card pane
 * beside it, each scrolling on its own under its own top app bar. Pages use it only when the
 * window is expanded (`useWindowClass`); narrower, they show one pane and the page scrolls.
 */
export function TwoPanes({ side, children }: { side: ReactNode; children: ReactNode }) {
  return (
    <div className="flex gap-6 pr-4">
      <div
        className="cp-pane--scroll min-w-0 flex-none"
        style={{ width: 'clamp(360px, 32vw, 460px)' }}
      >
        {side}
      </div>
      <div className="cp-pane--scroll cp-pane--card min-w-0 flex-1">{children}</div>
    </div>
  )
}
