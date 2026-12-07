import type { ReactNode } from 'react'

/** Read by screen readers, not shown. `live` announces changes politely. */
export function VisuallyHidden({ children, live }: { children: ReactNode; live?: boolean }) {
  return (
    <span className="sr-only" aria-live={live ? 'polite' : undefined}>
      {children}
    </span>
  )
}
