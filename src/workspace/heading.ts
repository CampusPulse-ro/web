import { markOf, type Source, type TitleMark } from './flight'
import type { Box } from './layout'

/** A page's or a screen's own heading, and how it is drawn. */
export interface Heading {
  box: Box
  mark: TitleMark
  className: string
}

/** The row's title, from the heading's corner. */
export const rowTitle = (source: Source, heading: Heading): TitleMark | null =>
  source.title && {
    ...source.title,
    x: source.title.x + source.box.x - heading.box.x,
    y: source.title.y + source.box.y - heading.box.y,
  }

/** A heading, if it is in sight (not still loading, not scrolled away). */
export function headingOf(element: Element | null | undefined): Heading | null {
  if (!element) return null
  const rect = element.getBoundingClientRect()
  const mark = markOf(element, rect.left, rect.top)
  if (!mark || rect.bottom < 64 || rect.top > window.innerHeight) return null
  return {
    box: { x: rect.left, y: rect.top, w: rect.width, h: rect.height },
    mark,
    className: element.className,
  }
}
