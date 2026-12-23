import { m, useMotionValueEvent, useTransform } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import { useReducedMotion } from '../design/media'
import {
  boxBetween,
  colorBetween,
  copyShownAt,
  cornersBetween,
  mix,
  shownAt,
  sourceOf,
  type Source,
  type TitleMark,
} from '../workspace/flight'
import { headingOf, inSight, rowTitle, titleOf, type Heading } from '../workspace/heading'
import type { Box } from '../workspace/layout'
import { SourceCopy } from '../workspace/SourceCopy'
import { TitleFlight } from '../workspace/TitleFlight'
import { useFlight } from '../workspace/useFlight'
import { focusWhenThere } from './arrival'
import { takeLeaving, takeOrigin, type LeftPage } from './origin'

/** A page on its way out of its card (or row, or avatar), or back into it. */
interface Trip {
  way: 'out' | 'home'
  source: Source
  heading: Heading | null
  /** The page left: under the new one, or on top of the list on its way home. */
  left: LeftPage
  /** The page's place in the window: beside the rail, up to the dock. */
  place: Box
}

/** How far the card's title is from the page's own. */
interface Shift {
  x: number
  y: number
}

const SURFACE = 'var(--color-surface)'
const SQUARE = '0px 0px 0px 0px'

/** Where each entry of the tab's history was scrolled to, for Back. */
const scrolls = new Map<string, number>()

/** The part of the window that is the page's. */
function placeOf(main: HTMLElement): Box {
  const rect = main.getBoundingClientRect()
  const x = rect.left + parseFloat(getComputedStyle(main).paddingLeft)
  return { x, y: 0, w: rect.right - x, h: window.innerHeight }
}

/** `box` cut out of something `from` (left, top) and `size` big. */
const inset = (box: Box, from: { x: number; y: number }, size: { w: number; h: number }) =>
  [box.y - from.y, from.x + size.w - box.x - box.w, from.y + size.h - box.y - box.h, box.x - from.x]
    .map((side) => `${side}px`)
    .join(' ')

const linesIn = (mark: TitleMark | null) => mark?.text.split('\n').length ?? 0

/** The trip that the change of pages makes, if it makes one; the card Back returns to. */
function tripFor(
  page: HTMLElement,
  back: boolean,
): { trip: Trip | null; card: HTMLElement | null } {
  const origin = takeOrigin()
  const leaving = takeLeaving()
  const place = placeOf(page)
  if (!back)
    return {
      card: null,
      trip: origin && {
        way: 'out',
        source: origin.source,
        // Only a title the two share travels.
        heading: origin.source.title && headingOf(titleOf(page)),
        left: origin.page,
        place,
      },
    }
  const card =
    leaving && page.querySelector<HTMLElement>(`[data-origin-key="${CSS.escape(leaving.key)}"]`)
  if (!card || !leaving || !inSight(card)) return { card, trip: null }
  const source = sourceOf(card, leaving.heading?.mark.text.replace(/\n/g, ' '))
  const heading = source.title && leaving.heading
  if (leaving.title && heading) {
    leaving.title.style.opacity = '0'
    // On more lines than the page has it, it would run over the line under the heading.
    const under = leaving.title.closest('h1')?.nextElementSibling
    if (under instanceof HTMLElement && linesIn(source.title) > linesIn(heading.mark))
      under.style.opacity = '0'
  }
  return { card, trip: { way: 'home', source, heading, left: leaving.page, place } }
}

/** On its way out the page itself is drawn in the box: cut to it, and moved as far as its heading
 * is from the card's title, so that the title stays in its place on it. */
function dress(page: HTMLElement, { source, place }: Trip, shift: Shift, p: number) {
  const box = boxBetween(source.box, place, p)
  const [dx, dy] = [mix(shift.x, 0, p), mix(shift.y, 0, p)]
  const { left, width, height } = page.getBoundingClientRect()
  // Its own left edge, whatever it is moved by now.
  const from = { x: left - new DOMMatrixReadOnly(getComputedStyle(page).transform).m41, y: 0 }
  const cut = inset({ ...box, x: box.x - dx, y: box.y - dy }, from, { w: width, h: height })
  Object.assign(page.style, {
    transform: `translate(${dx}px, ${dy}px)`,
    clipPath: `inset(${cut} round ${cornersBetween(source.radius, SQUARE, p)})`,
    backgroundColor: colorBetween(source.color, SURFACE, p),
  })
  page.style.setProperty('--flight-shown', String(shownAt(p)))
}

/** Over the page it was on, its heading out of sight while a copy of it travels. */
function prepare(page: HTMLElement, { heading }: Trip) {
  page.dataset.flight = ''
  const title = heading && titleOf(page)
  if (title) title.style.opacity = '0'
}

function undress(page: HTMLElement) {
  delete page.dataset.flight
  Object.assign(page.style, { transform: '', clipPath: '', backgroundColor: '' })
  page.style.removeProperty('--flight-shown')
  const title = titleOf(page)
  if (title) title.style.opacity = ''
}

/**
 * What happens as one page gives way to another (#217). A page opened from a card grows out of it,
 * over the page it was on, and Back runs it into the card again, both read from one number like
 * the panels (`useFlight`): the box, its colour, and the title, which travels between the card and
 * the page's heading. Back also returns to where the student was on the page, with focus on the
 * card; any other new page starts at its top, with focus on its heading, so a screen reader says
 * which page it is (on the page itself while the heading is still on its way).
 * Under reduced motion pages just change.
 *
 * It sits in the shell after `main`, so its layout effect runs when the new page is there.
 */
export function PageFlight({ main }: { main: RefObject<HTMLElement | null> }) {
  const { pathname, key } = useLocation()
  const navigation = useNavigationType()
  const reduced = useReducedMotion()
  const [trip, setTrip] = useState<Trip | null>(null)
  const { progress, fly } = useFlight(1)

  const now = useRef({ pathname, key })
  // Kept, not read when the address changes: reading it then lays the whole page out once more, on
  // every other day or week picked.
  const scrolled = useRef(0)
  useEffect(() => {
    const onScroll = () => {
      scrolled.current = window.scrollY
      scrolls.set(now.current.key, scrolled.current)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const focus = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const before = now.current
    now.current = { pathname, key }
    const page = main.current
    if (!page) return
    // The same page under a new address (a panel opened): it stays where it is.
    if (before.pathname === pathname) {
      if (before.key !== key) scrolls.set(key, scrolled.current)
      return
    }
    const back = navigation === 'POP'
    scrolled.current = back ? (scrolls.get(key) ?? 0) : 0
    window.scrollTo(0, scrolled.current)
    const next = tripFor(page, back)
    focus.current = next.card ?? page
    const taken = reduced ? null : next.trip
    setTrip(taken)
    if (!taken) return
    const out = taken.way === 'out'
    progress.jump(out ? 0 : 1)
    fly(out ? 1 : 0, () => setTrip(null))
  }, [pathname, key, navigation, reduced, main, progress, fly])

  const shown = useRef(pathname)
  useEffect(() => {
    if (shown.current === pathname) return
    shown.current = pathname
    focus.current?.focus({ preventScroll: true })
    const page = main.current
    if (page && focus.current === page) return focusWhenThere(page, 'h1')
  }, [pathname, main])

  const from = trip?.heading ? rowTitle(trip.source, trip.heading) : null
  const heading = trip?.heading
  const shiftX = from && heading ? from.x - heading.mark.x : 0
  const shiftY = from && heading ? from.y - heading.mark.y : 0
  const draw = (p: number) => {
    if (main.current && trip?.way === 'out') dress(main.current, trip, { x: shiftX, y: shiftY }, p)
  }
  useMotionValueEvent(progress, 'change', draw)
  useLayoutEffect(() => {
    const page = main.current
    if (!page || trip?.way !== 'out') return
    prepare(page, trip)
    dress(page, trip, { x: shiftX, y: shiftY }, 0)
    return () => undress(page)
  }, [trip, shiftX, shiftY, main])

  const viewport = trip && { w: window.innerWidth, h: window.innerHeight }
  const clipPath = useTransform(progress, (p) =>
    trip && viewport
      ? `inset(${inset(boxBetween(trip.source.box, trip.place, p), { x: 0, y: 0 }, viewport)} round ${cornersBetween(trip.source.radius, SQUARE, p)})`
      : 'none',
  )
  const backgroundColor = useTransform(progress, (p) =>
    trip?.way === 'home' ? colorBetween(trip.source.color, SURFACE, p) : 'rgba(0,0,0,0)',
  )
  const copyShown = useTransform(progress, copyShownAt)
  const pageShown = useTransform(progress, shownAt)
  const x = useTransform(progress, (p) => mix(shiftX, 0, p))
  const y = useTransform(progress, (p) => mix(shiftY, 0, p))

  if (!trip) return null
  return (
    <>
      {trip.way === 'out' && <Left page={trip.left} className="fixed inset-0 z-0" />}
      <m.div
        aria-hidden="true"
        inert
        className="pointer-events-none fixed inset-0 z-22"
        style={{ clipPath, backgroundColor }}
      >
        {trip.way === 'home' && (
          <m.div className="absolute inset-0" style={{ x, y, opacity: pageShown }}>
            <Left page={trip.left} className="absolute inset-0" />
          </m.div>
        )}
        <SourceCopy
          source={trip.source}
          opacity={copyShown}
          titled={!from}
          at={{ left: trip.source.box.x, top: trip.source.box.y }}
          className="absolute"
        />
        {from && trip.heading && (
          <TitleFlight
            from={from}
            heading={trip.heading}
            progress={progress}
            home={trip.way === 'home'}
          />
        )}
      </m.div>
    </>
  )
}

/** The page left, as it was, scrolled to where it was. */
function Left({ page, className }: { page: LeftPage; className: string }) {
  const scroller = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = scroller.current
    // Still on the page: the next one is made of the same elements, so there is nothing to show.
    if (!element || page.nodes.some((node) => node.isConnected && !page.frame.contains(node)))
      return
    // A course has hundreds of rows, and all of them would be laid out again for the few in sight.
    for (const [part, height] of page.unseen)
      Object.assign(part.style, {
        boxSizing: 'border-box',
        height: `${height}px`,
        contentVisibility: 'hidden',
      })
    page.frame.replaceChildren(...page.nodes)
    element.replaceChildren(page.frame, ...(page.bar ? [page.bar] : []))
    element.scrollTop = page.scroll
  }, [page])
  return (
    <div
      ref={scroller}
      aria-hidden="true"
      inert
      className={`pointer-events-none overflow-hidden ${className}`}
    />
  )
}
