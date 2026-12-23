import { m, type MotionValue } from 'motion/react'
import { useLayoutEffect, useRef } from 'react'
import { showTitle, type Source } from './flight'

/** The row's copy on a flight's box: what the row said, but the title, which travels by itself. */
export function SourceCopy({
  source,
  opacity,
  titled = !source.title,
  className = 'absolute top-0 left-0',
  at,
}: {
  source: Source
  opacity: MotionValue<number>
  /** It keeps its title: nothing on the panel says the same. */
  titled?: boolean
  className?: string
  at?: { left: number; top: number }
}) {
  const copy = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    showTitle(source, titled)
    copy.current?.replaceChildren(source.ghost)
  }, [source, titled])
  return (
    <m.div
      ref={copy}
      aria-hidden="true"
      inert
      className={`pointer-events-none ${className}`}
      style={{ ...at, opacity }}
    />
  )
}
