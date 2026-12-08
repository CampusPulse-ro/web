import type { ReactNode } from 'react'

/** Read by screen readers, not shown. `live` announces changes politely. */
export function VisuallyHidden({
  children,
  live,
}: {
  children: ReactNode
  /** Read out when it changes: `true` politely, `assertive` at once (a timer's last minute). */
  live?: boolean | 'assertive'
}) {
  return (
    <span
      className="sr-only"
      aria-live={live === 'assertive' ? 'assertive' : live ? 'polite' : undefined}
    >
      {children}
    </span>
  )
}
