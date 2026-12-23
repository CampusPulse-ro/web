import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * M3's top app bar. `large` (the phone): the headline scrolls away under a sticky 64 px bar whose
 * small title fades in and whose container lifts to `surface-container` once content runs under
 * it. Not large (wider windows, panes): one 64 px bar with the title and a subtitle. The title is
 * the page's `h1` either way.
 */
export function TopAppBar({
  title,
  smallTitle,
  subtitle,
  leading,
  actions,
  below,
  large = true,
}: {
  title: ReactNode
  /** What the collapsed bar shows, if shorter than the title. */
  smallTitle?: ReactNode
  subtitle?: ReactNode
  /** A back button. */
  leading?: ReactNode
  actions?: ReactNode
  /** Under the title: a segmented control, a nudge. */
  below?: ReactNode
  large?: boolean
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [collapsed, setCollapsed] = useState(false)
  useEffect(() => {
    const element = heading.current
    if (!large || !element) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        // Gone up under the bar; not just cut off while the page grows out of its card.
        const { isIntersecting, boundingClientRect } = entry
        setCollapsed(!isIntersecting && boundingClientRect.top < 64)
      },
      {
        // The pane that scrolls, or the page.
        root: element.closest('.cp-pane--scroll'),
        rootMargin: '-64px 0px 0px 0px',
        threshold: 0,
      },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [large])

  return (
    <>
      <div className="cp-appbar" data-collapsed={large ? collapsed : false}>
        {leading ?? <span className="w-2" />}
        {large ? (
          <div className="cp-appbar-title truncate text-title-l" aria-hidden="true">
            {smallTitle ?? title}
          </div>
        ) : (
          <div className="min-w-0 flex-1 px-2">
            <h1 className="m-0 truncate text-title-l">{title}</h1>
            {subtitle && (
              <p className="m-0 truncate text-body-s text-on-surface-variant">{subtitle}</p>
            )}
          </div>
        )}
        <div className="flex flex-none items-center gap-1 pr-1">{actions}</div>
      </div>
      {large && (
        <div className="cp-appbar-large">
          <h1 ref={heading} className="m-0 text-headline-m">
            {title}
          </h1>
          {subtitle && <p className="m-0 mt-1 text-body-l text-on-surface-variant">{subtitle}</p>}
          {below}
        </div>
      )}
      {!large && below && <div className="px-4 pb-3">{below}</div>}
    </>
  )
}
