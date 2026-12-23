import { headingOf, titleOf, type Heading } from '../workspace/heading'
import { sourceOf, type Source } from '../workspace/flight'

/** A page that has just been left, to show under or over the next one while they change places. */
export interface LeftPage {
  /** What it was in: the shell's `main`, empty, and the phone's navigation bar. */
  frame: HTMLElement
  bar: Element | null
  /** Its own elements: React has let them go by the time they are shown again. */
  nodes: Element[]
  scroll: number
  /** Its parts out of the window, with their heights: shown again, they only take their room. */
  unseen: [HTMLElement, number][]
}

/** The parts of `parent` that are out of the window, as big as they come. */
function outOfSight(parent: Element, found: [HTMLElement, number][] = []) {
  for (const child of parent.children) {
    if (!(child instanceof HTMLElement) || !child.firstElementChild) continue
    const { top, bottom, height } = child.getBoundingClientRect()
    if (height === 0 || (top >= 0 && bottom <= window.innerHeight)) continue
    if (bottom <= 0 || top >= window.innerHeight) found.push([child, height])
    else outOfSight(child, found)
  }
  return found
}

function capture(): LeftPage | null {
  const main = document.getElementById('main')
  if (!main) return null
  const frame = main.cloneNode(false) as HTMLElement
  frame.removeAttribute('id')
  frame.removeAttribute('tabindex')
  return {
    frame,
    bar: document.querySelector('.cp-navbar')?.cloneNode(true) as Element | null,
    nodes: [...main.children],
    scroll: window.scrollY,
    unseen: outOfSight(main),
  }
}

/** Long enough for a page's code to come; after it, the tap wasn't what opened the page. */
const FRESH = 700
const fresh = (at: number) => performance.now() - at < FRESH

let origin: { source: Source; page: LeftPage; at: number } | null = null

/**
 * Call on the tap (or click) that opens a page: it will grow out of this element. `title`: what
 * the page's heading will say, if the element says it too: that title travels.
 */
export function rememberOrigin(element: Element, title?: string) {
  const page = capture()
  if (page) origin = { source: sourceOf(element, title), page, at: performance.now() }
}

/** What the page that has just opened grew out of, once. */
export function takeOrigin() {
  const taken = origin && fresh(origin.at) ? origin : null
  origin = null
  return taken
}

export interface Leaving {
  /** The card or row it grew out of carries it (`data-origin-key`). */
  key: string
  page: LeftPage
  /** Its heading, if it was in sight, and the element itself. */
  heading: Heading | null
  title: HTMLElement | null
  at: number
}
let leaving: Leaving | null = null

/**
 * Call when a page that grew out of a card closes, while it is still on the page (a layout
 * effect's cleanup): Back can run it into that card again.
 */
export function rememberLeaving(key: string) {
  const page = capture()
  const title = titleOf(document.getElementById('main'))
  if (page) leaving = { key, page, heading: headingOf(title), title, at: performance.now() }
}

/** The page left just now, if any, once. */
export function takeLeaving() {
  const taken = leaving && fresh(leaving.at) ? leaving : null
  leaving = null
  return taken
}
