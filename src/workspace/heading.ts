import { markOf, type Source, type TitleMark } from './flight'
import type { Box } from './layout'

/** A page's or a screen's own heading, and how it is drawn. */
export interface Heading {
  box: Box
  mark: TitleMark
}

/** The row's title, from the heading's corner. */
export const rowTitle = (source: Source, heading: Heading): TitleMark | null =>
  source.title && {
    ...source.title,
    x: source.title.x + source.box.x - heading.box.x,
    y: source.title.y + source.box.y - heading.box.y,
  }

/** The element that says a page's title: its `h1`, or the part of it that is the title. */
export const titleOf = (page: ParentNode | null) =>
  page?.querySelector<HTMLElement>('[data-page-title]') ??
  page?.querySelector<HTMLElement>('h1') ??
  null

/** Where the page starts for `element`: under the app bar, unless it is in it. */
const edgeFor = (element: Element) => (element.closest('.cp-appbar') ? 0 : 64)

/** Whether it can be seen: not scrolled away, up under the app bar or down. */
export function inSight(element: Element): boolean {
  const { top, bottom, width } = element.getBoundingClientRect()
  return width > 0 && bottom > edgeFor(element) && top < window.innerHeight
}

/** A heading, if it is in sight (not still loading, not scrolled away). */
export function headingOf(element: Element | null | undefined): Heading | null {
  if (!element) return null
  const rect = element.getBoundingClientRect()
  const mark = markOf(element, rect.left, rect.top)
  if (!mark || !inSight(element)) return null
  return {
    box: { x: rect.left, y: rect.top, w: rect.width, h: rect.height },
    mark,
  }
}
