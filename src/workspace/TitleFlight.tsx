import { m, type MotionValue } from 'motion/react'
import { linesOf, type TitleMark } from './flight'
import type { Heading } from './heading'
import { useTitleStyle } from './useFlight'

/** The title on its way between a row and a heading, which waits out of sight meanwhile. */
export function TitleFlight({
  from,
  heading: { box, mark },
  progress,
  home,
}: {
  from: TitleMark
  heading: Heading
  progress: MotionValue<number>
  /** Back into the row, whose lines it has from the start. */
  home: boolean
}) {
  const style = useTitleStyle(progress, from, mark)
  return (
    <m.div
      aria-hidden="true"
      className="pointer-events-none"
      style={{
        ...style,
        fontSize: mark.size,
        position: 'fixed',
        zIndex: 10,
        left: box.x,
        top: box.y,
        ...linesOf(home ? from : mark, mark),
        originX: `${mark.x}px`,
        originY: `${mark.y}px`,
      }}
    >
      {home ? from.text : mark.text}
    </m.div>
  )
}
