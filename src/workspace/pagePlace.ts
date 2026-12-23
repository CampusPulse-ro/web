import { easing } from '../design/motion'

/**
 * The page stays where the student was looking when the dock changes its width (#206). A panel
 * docking or leaving lays the page out again: narrower or wider, maybe in one column instead of
 * two, so the row just pressed could end up hundreds of pixels away. `holdPlace` notes where it is
 * before the change; `settlePlace`, before the browser paints the new layout, scrolls so that it
 * is at the same height again, and answers what is left for the page to glide (a sideways shift,
 * or a height it can't scroll to).
 */
interface Mark {
  element: Element
  /** How to find it again if the new layout built it anew. */
  selector: string | null
  left: number
  top: number
}

let held: { marks: Mark[]; path: string; glide: boolean } | null = null

const page = () => document.getElementById('main')

/** Under the app bar, and not at the very bottom. */
const inSight = (rect: DOMRect) =>
  rect.width > 0 && rect.height > 0 && rect.top >= 64 && rect.top < window.innerHeight - 40

const attribute = (element: Element) => {
  for (const name of ['data-panel-origin', 'data-cell', 'data-origin-key']) {
    const value = element.getAttribute(name)
    if (value !== null) return `[${name}="${CSS.escape(value)}"]`
  }
  return element.id ? `#${CSS.escape(element.id)}` : null
}

const ITEMS = '[data-panel-origin], [data-cell], h2, h3, li'

/**
 * The first thing under the app bar, by asking what is drawn there. Not by measuring every item:
 * that lays out all of a long page, the parts it skips while they are off screen too (half a
 * second on a slow laptop).
 */
function firstInSight(main: HTMLElement): Element | null {
  const { left, width } = main.getBoundingClientRect()
  const x = left + parseFloat(getComputedStyle(main).paddingLeft) + 80
  for (let y = 72; y < window.innerHeight - 40; y += 24)
    for (const at of [x, left + width / 2]) {
      const item = document.elementFromPoint(at, y)?.closest(ITEMS)
      if (item && main.contains(item) && inSight(item.getBoundingClientRect())) return item
    }
  return null
}

/**
 * Notes where the page is: by the row the panel came from (`origin`) when it can be seen, and by
 * the first thing under the app bar (which stands in where the new layout has no such row).
 * `glide` false: a width being dragged, which only has to stay put.
 */
export function holdPlace(origin: string | null, glide = true) {
  const main = page()
  if (!main) return
  const row = origin
    ? [...main.querySelectorAll(origin)].find((element) => inSight(element.getBoundingClientRect()))
    : null
  const marks = [row, firstInSight(main)].flatMap((element): Mark[] => {
    if (!element) return []
    const { left, top } = element.getBoundingClientRect()
    return [{ element, selector: attribute(element), left, top }]
  })
  held = marks.length > 0 ? { marks, path: window.location.pathname, glide } : null
}

/** What scrolls `element`: a pane, or the window. */
function scrollerOf(element: Element): Element {
  for (let at = element.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at)
    if ((overflowY === 'auto' || overflowY === 'scroll') && at.scrollHeight > at.clientHeight)
      return at
  }
  return document.scrollingElement ?? document.documentElement
}

/** Puts the page back where `holdPlace` saw it; answers the shift left to glide from. */
export function settlePlace(): { x: number; y: number } {
  const place = held
  held = null
  const main = page()
  if (!place || !main || place.path !== window.location.pathname) return { x: 0, y: 0 }
  for (const mark of place.marks) {
    const element = mark.element.isConnected
      ? mark.element
      : mark.selector
        ? main.querySelector(mark.selector)
        : null
    const now = element?.getBoundingClientRect()
    if (!element || !now || now.width === 0) continue
    scrollerOf(element).scrollTop += now.top - mark.top
    if (!place.glide) return { x: 0, y: 0 }
    const after = element.getBoundingClientRect()
    return { x: mark.left - after.left, y: mark.top - after.top }
  }
  return { x: 0, y: 0 }
}

/** The page comes from (x, y) into its place as the panel flies; its app bars only sideways. */
export function glidePage(main: HTMLElement, x: number, y: number): Animation[] {
  if (Math.abs(x) + Math.abs(y) <= 1) return []
  const timing = { duration: easing.panelFlight.ms, easing: easing.panelFlight.curve }
  const from = (dx: number, dy: number) => [
    { transform: `translate(${dx}px, ${dy}px)` },
    { transform: 'none' },
  ]
  const bars = Math.abs(y) > 1 ? [...main.querySelectorAll('.cp-appbar')] : []
  return [main.animate(from(x, y), timing), ...bars.map((bar) => bar.animate(from(0, -y), timing))]
}

/** How far the page is from its place while it glides: a box measured in it is off by this. */
export function glideOffset(): { x: number; y: number } {
  const main = page()
  const transform = main ? getComputedStyle(main).transform : 'none'
  if (transform === 'none') return { x: 0, y: 0 }
  const matrix = new DOMMatrixReadOnly(transform)
  return { x: matrix.m41, y: matrix.m42 }
}
