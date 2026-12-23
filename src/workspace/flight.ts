import type { Transition } from 'motion/react'
import type { CSSProperties } from 'react'
import type { PanelRef } from '../activities/refs'
import type { Box } from './layout'

/** What opens a panel names it: the row the panel goes back into. */
export const rowSelector = (ref: PanelRef) => `[data-panel-origin="${CSS.escape(ref)}"]`

/** A title as it is drawn somewhere: its first line's left and middle, its letters and lines. */
export interface TitleMark {
  x: number
  y: number
  size: number
  spacing: number
  /** A line's height. */
  line: number
  /** What it can take before it breaks. */
  width: number
  /** The most lines it has there, where that is limited ("…" ends the last one). */
  lines: number | null
}

/** What a panel grows out of, and goes back into: the row, chip or button as it looks now. */
export interface Source {
  box: Box
  color: string
  /** Its four corners ("16px 16px 4px 4px"). */
  radius: string
  /** A copy of it, to show on the panel's box as it leaves, and as it comes back. */
  ghost: HTMLElement
  /** Where it has the panel's title, from its top left corner: that title travels, so the copy
   * leaves its place empty (`showTitle`). Null where it says something else. */
  title: TitleMark | null
  /** The copy's own title. */
  copied: HTMLElement | null
}

/** The panel's flight to and from its row: quicker than the page's springs, no overshoot, and
 * over when it looks over (the last pixel isn't waited for). */
export const PANEL_FLIGHT = {
  type: 'spring',
  stiffness: 620,
  damping: 2 * 0.92 * Math.sqrt(620),
  mass: 1,
  restDelta: 0.5,
  restSpeed: 20,
} as const satisfies Transition

/** The panel's corners (`--radius-xl`), written as `Source.radius` is, so the one turns into the other. */
export const PANEL_RADIUS = '28px 28px 28px 28px'

/** An element's corners in px, a pill's as half its height. */
function cornersOf(style: CSSStyleDeclaration, height: number): string {
  return [
    style.borderTopLeftRadius,
    style.borderTopRightRadius,
    style.borderBottomRightRadius,
    style.borderBottomLeftRadius,
  ]
    .map((corner) => {
      const value = parseFloat(corner) || 0
      return `${Math.min(corner.endsWith('%') ? (value / 100) * height : value, height / 2)}px`
    })
    .join(' ')
}

/** The innermost element that says exactly `text`. */
function saying(element: Element, text: string): Element | null {
  for (const child of element.children) {
    const found = saying(child, text)
    if (found) return found
  }
  return element.textContent?.trim() === text ? element : null
}

/** How `element` draws its text, from (`left`, `top`). */
export function markOf(element: Element, left: number, top: number): TitleMark | null {
  const range = document.createRange()
  range.selectNodeContents(element)
  const line = [...range.getClientRects()].find((rect) => rect.width > 0)
  if (!line) return null
  const style = getComputedStyle(element)
  return {
    x: line.left - left,
    y: line.top + line.height / 2 - top,
    size: parseFloat(style.fontSize),
    spacing: parseFloat(style.letterSpacing) || 0,
    line: parseFloat(style.lineHeight) || line.height,
    width: element.getBoundingClientRect().right - line.left - parseFloat(style.paddingRight),
    lines: style.whiteSpace === 'nowrap' ? 1 : parseInt(style.webkitLineClamp) || null,
  }
}

/** A title on its way from where `from` draws it to where `to` does, as what moves the one drawn
 * at `to` (from its first line's left middle). */
export function titleBetween(from: TitleMark, to: TitleMark, p: number) {
  const scale = mix(from.size / to.size, 1, p)
  const line = mix((from.line * to.size) / from.size, to.line, p)
  return {
    x: mix(from.x - to.x, 0, p),
    // Its lines are the row's at first, which moves the first one's middle.
    y: mix(from.y - to.y, 0, p) - ((line - to.line) / 2) * scale,
    scale,
    letterSpacing: mix((from.spacing * to.size) / from.size, to.spacing, p),
    lineHeight: line,
  }
}

/** The style that ends a title as `mark` does. */
export const clampOf = (mark: TitleMark): CSSProperties =>
  mark.lines === null
    ? {}
    : {
        display: '-webkit-box',
        WebkitBoxOrient: 'vertical',
        WebkitLineClamp: mark.lines,
        overflow: 'hidden',
      }

/** How wide the title at `to` is as `from` lays it out: its lines break where they do there. */
export const widthAt = (from: TitleMark, to: TitleMark) => (from.width * to.size) / from.size

/** `title`: the panel's, to find in it. */
export function sourceOf(element: Element, title?: string): Source {
  const rect = element.getBoundingClientRect()
  const style = getComputedStyle(element)
  const ghost = element.cloneNode(true) as HTMLElement
  for (const node of [ghost, ...ghost.querySelectorAll('*')])
    for (const name of ['id', 'data-panel-origin', 'data-shelf-chip', 'data-cell', 'tabindex'])
      node.removeAttribute(name)
  // The box around it has its fill and its size; it keeps its text, icons and paddings.
  Object.assign(ghost.style, {
    background: 'none',
    boxShadow: 'none',
    margin: '0',
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  })
  const named = title ? saying(element, title) : null
  const mark = named && markOf(named, rect.left, rect.top)
  const copied = mark && title ? saying(ghost, title) : null
  const clear = style.backgroundColor === 'transparent' || style.backgroundColor.endsWith(', 0)')
  return {
    box: { x: rect.left, y: rect.top, w: rect.width, h: rect.height },
    color: clear ? 'var(--color-surface-container)' : style.backgroundColor,
    radius: cornersOf(style, rect.height),
    ghost,
    title: mark,
    copied: copied instanceof HTMLElement ? copied : null,
  }
}

/** The part of the way from `a` to `b` that is done. */
export const mix = (a: number, b: number, p: number) => a + (b - a) * p

export const boxBetween = (a: Box, b: Box, p: number): Box => ({
  x: mix(a.x, b.x, p),
  y: mix(a.y, b.y, p),
  w: mix(a.w, b.w, p),
  h: mix(a.h, b.h, p),
})

/** `cornersOf` two boxes. */
export function cornersBetween(a: string, b: string, p: number): string {
  const to = b.split(' ').map(parseFloat)
  return a
    .split(' ')
    .map((corner, i) => `${mix(parseFloat(corner), to[i], p)}px`)
    .join(' ')
}

export const colorBetween = (a: string, b: string, p: number) =>
  p >= 1 ? b : `color-mix(in srgb, ${b} ${Math.max(0, p) * 100}%, ${a})`

const clamp = (value: number) => Math.max(0, Math.min(1, value))
/** What is on the panel shows as soon as the box opens, and goes as it comes home… */
export const shownAt = (p: number) => clamp((p - 0.04) / 0.26)
/** …where the row's copy takes over. */
export const copyShownAt = (p: number) => clamp(1 - p / 0.26)

/** Whether the copy shows its title, or leaves its place to the one travelling. */
export function showTitle(source: Source, shown: boolean) {
  if (source.copied) source.copied.style.visibility = shown ? '' : 'hidden'
}
