import { m, useMotionValue, useMotionValueEvent, usePresence, useTransform } from 'motion/react'
import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityView } from '../activities/ActivityViewLazy'
import { DueLine } from '../activities/DueLine'
import { CourseAvatar } from '../activities/CourseAvatar'
import { useCourseLooks } from '../activities/courseLook'
import { cachedPanelInfo, usePanelInfo } from '../activities/info'
import { usePanelHead } from '../activities/panelHead'
import type { PanelRef } from '../activities/refs'
import { Icon } from '../components/Icon'
import { IconButton } from '../components/IconButton'
import { MenuButton, type MenuEntry } from '../components/Menu'
import { useSnackbar } from '../components/snackbarContext'
import { useReducedMotion } from '../design/media'
import { PANEL_FLIGHT, springs } from '../design/motion'
import { panelTitleId, useWorkspace } from './context'
import {
  boxBetween,
  brokenText,
  colorBetween,
  copyShownAt,
  cornersBetween,
  mix,
  PANEL_RADIUS,
  rowSelector,
  shownAt,
  sourceOf,
  linesOf,
  type Source,
  type TitleMark,
} from './flight'
import { zoneAt, type Zone } from './geometry'
import { canStackBelow, keepInside, type Box } from './layout'
import { glideOffset } from './pagePlace'
import { SourceCopy } from './SourceCopy'
import { useFlight, useGlide, useTitleStyle } from './useFlight'
import { useViewport } from './viewport'
import { openOutside } from '../addresses'

export type PanelMode = 'dock' | 'float' | 'max' | 'side'

/** How far the pointer moves before a press on the header becomes a drag. */
const DRAG_START = 4

/** The panel's address: the current page with this panel open (Copy link). */
function linkTo(ref: PanelRef) {
  const url = new URL(window.location.href)
  url.searchParams.set('open', ref)
  return url.toString()
}

/** The row's rectangle, if it is on screen: where the row will be once the page has stopped
 * gliding. */
function rowBoxOf(row: Element): Box | null {
  const rect = row.getBoundingClientRect()
  if (rect.width === 0 || rect.bottom <= 0 || rect.top >= window.innerHeight) return null
  const glide = row.closest('main') ? glideOffset() : { x: 0, y: 0 }
  return { x: rect.left - glide.x, y: rect.top - glide.y, w: rect.width, h: rect.height }
}

/** The rectangle of a panel's chip on the shelf (past four: the shelf's last one). */
function chipBoxOf(ref: PanelRef): Box | null {
  const chip =
    document.querySelector(`[data-shelf-chip="${CSS.escape(ref)}"]`)?.parentElement ??
    document.querySelector('[data-shelf]')?.lastElementChild
  // Its own size, not the size it is popping in from.
  if (!(chip instanceof HTMLElement)) return null
  const rect = chip.getBoundingClientRect()
  const [w, h] = [chip.offsetWidth, chip.offsetHeight]
  return { x: rect.left + (rect.width - w) / 2, y: rect.top + (rect.height - h) / 2, w, h }
}

/** The panel's title (`text-title-l`, under the 56 px header), from the panel's corner. */
const TITLE: TitleMark = {
  x: 24,
  y: 56 + 14,
  size: 22,
  weight: 400,
  color: 'var(--color-on-surface)',
  spacing: 0,
  line: 28,
  width: 0,
  lines: 2,
  text: '',
}

/** The title's lines in the panel, whatever it is drawn as now. */
function linesAtRest(element: HTMLElement | null): string | null {
  if (!element) return null
  const { letterSpacing, fontWeight } = element.style
  Object.assign(element.style, { letterSpacing: `${TITLE.spacing}px`, fontWeight: TITLE.weight })
  const lines = brokenText(element)
  Object.assign(element.style, { letterSpacing, fontWeight })
  return lines
}

const SURFACE = 'var(--color-surface-container-low)'

/** Where a flight starts or ends when it isn't the panel's place. */
interface Away {
  box: Box
  /** The row or chip there, whose look it takes on. */
  source: Source | null
  /** Into its chip on the shelf, which comes up as the panel goes. */
  fades?: boolean
}

/**
 * A workspace panel (`courses-ux/03` §3.4): a labelled region with a 56 px header (course chip,
 * kind, ⋮, maximise, minimise, close) that is also its drag handle, the activity's name as its
 * title, and the activity view scrolling below. Non-modal: the page and the other panels stay
 * usable.
 *
 * One object moves (#207): the row (or shelf chip) it is opened from grows into the panel, and
 * the row's title travels to be the panel's. What the list already knew (the course, the kind,
 * when it's due) and the buttons are there from the start, laid out at the size the panel will
 * have, so nothing moves inside it; the rest of the row fades off it. Closing runs it all back
 * into the row, where the row is once the page has its new width. Without a row it slides in
 * from the right. Reduced motion: it fades.
 */
export function PanelFrame({
  panelRef,
  box,
  mode,
  column,
  z,
}: {
  panelRef: PanelRef
  box: Box
  mode: PanelMode
  column: number | null
  z: number
}) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const viewport = useViewport()
  const reduced = useReducedMotion()
  const snack = useSnackbar()
  const looks = useCourseLooks()
  const { info } = usePanelInfo(panelRef)
  const [isPresent, safeToRemove] = usePresence()
  const titleId = panelTitleId(panelRef)
  const section = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  /** The title as its lines break in the panel. */
  const [lines, setLines] = useState<string | null>(null)

  // While dragged by its header: the panel's box under the pointer.
  const [drag, setDrag] = useState<Box | null>(null)
  const [keyboard, setKeyboard] = useState<'move' | 'resize' | null>(null)
  // The ref it opened with: another one later is the same panel showing something else (#175).
  const [firstRef] = useState(panelRef)
  // The frame first, its content just after (#191): building an activity's view took the first
  // 250–300 ms after the tap, before the flight's first frame. As a transition React builds it in
  // slices between the flight's frames; the content is hidden under the flight until it lands.
  const [content, setContent] = useState(false)
  useEffect(() => startTransition(() => setContent(true)), [])
  const previous = ws.backOf(panelRef)
  /** The list knew when it's due: said while the rest is built, where the view will say it. */
  const known = info?.kind === 'cv' && info.dated ? <DueLine info={info} /> : undefined

  const title =
    info?.title ?? (panelRef.startsWith('cm:') ? t('panel.activity') : t('panel.untitled'))
  const { kind: kindLabel, icon: kindIcon, course } = usePanelHead(info)
  const look = course ? looks(course) : null
  const cvUrl = info?.kind === 'cv' ? info.cvUrl : null
  const where = ws.layout
  // Not `mode`: a maximised side sheet is still a side sheet (#203).
  const maximised = where.maximised === panelRef

  const leaving = !isPresent
  const fullBox = drag ?? box
  const { progress, fly } = useFlight(reduced ? 1 : 0)
  // Where it comes from (a row, a shelf chip, else the right edge), then where it goes; null while
  // it is in its place.
  const [away, setAway] = useState<Away | null>(() => {
    if (reduced) return null
    const source = ws.takeOrigin(panelRef)?.source ?? null
    return { box: source?.box ?? { ...box, x: viewport.w + 16 }, source }
  })
  const latest = useRef({ ws, title, box, viewport, safeToRemove })
  useLayoutEffect(() => {
    latest.current = { ws, title, box, viewport, safeToRemove }
  })
  useLayoutEffect(() => {
    const page = section.current?.ownerDocument
    if (reduced || !page) return
    if (!leaving) {
      setLines(linesAtRest(heading.current))
      fly(1, () => setAway(null))
      return
    }
    // Looked up as it leaves, once the page has its new width: the row may be elsewhere, with
    // other lines, and the chip is only there now.
    const { ws, title, box, viewport, safeToRemove } = latest.current
    const exit = ws.exitTo(panelRef)
    // Built anew in the page's new layout, it is found by its name.
    const row =
      exit?.to === 'row'
        ? exit.row.isConnected
          ? exit.row
          : page.querySelector(rowSelector(panelRef))
        : null
    const chip = exit?.to === 'shelf' ? chipBoxOf(panelRef) : null
    const home = row && rowBoxOf(row)
    setAway(
      row && home
        ? { box: home, source: sourceOf(row, title) }
        : chip
          ? { box: chip, source: null, fades: true }
          : { box: { ...box, x: viewport.w + 16 }, source: null },
    )
    fly(0, () => safeToRemove?.())
  }, [leaving, reduced, panelRef, fly])

  // The box: read from the flight while it is away, moved from place to place else (docked, a
  // divider dragged, maximised).
  const start = away ? away.box : box
  const left = useMotionValue(start.x)
  const top = useMotionValue(start.y)
  const width = useMotionValue(start.w)
  const height = useMotionValue(start.h)
  const opacity = useMotionValue(reduced ? 0 : 1)
  const draw = () => {
    if (!away) return
    const p = progress.get()
    const now = boxBetween(away.box, fullBox, p)
    left.set(now.x)
    top.set(now.y)
    width.set(now.w)
    height.set(now.h)
    opacity.set(away.fades ? shownAt(p) : 1)
  }
  useLayoutEffect(draw)
  useMotionValueEvent(progress, 'change', draw)
  const still = away === null
  // It follows the pointer; leaving the dock, it eases to its floating size.
  const move = reduced || drag ? { duration: 0 } : PANEL_FLIGHT
  const size = reduced ? { duration: 0 } : drag ? springs.spatialFast : PANEL_FLIGHT
  useGlide(left, fullBox.x, move, still)
  useGlide(top, fullBox.y, move, still)
  useGlide(width, fullBox.w, size, still)
  useGlide(height, fullBox.h, size, still)
  useGlide(
    opacity,
    reduced && leaving ? 0 : 1,
    { duration: 0.15, onComplete: () => (reduced && leaving ? safeToRemove?.() : undefined) },
    reduced,
  )

  // What is on it.
  const source = away?.source ?? null
  const backgroundColor = useTransform(progress, (p) =>
    source ? colorBetween(source.color, SURFACE, p) : SURFACE,
  )
  const borderRadius = useTransform(progress, (p) =>
    source ? cornersBetween(source.radius, PANEL_RADIUS, p) : PANEL_RADIUS,
  )
  const shown = useTransform(progress, (p) => (source ? shownAt(p) : 1))
  const copyShown = useTransform(progress, copyShownAt)
  // The title travels, and what is around it moves up or down as far, so it never crosses it.
  const named = source?.title ?? null
  const around = useTransform(progress, (p) => (named ? mix(named.y - TITLE.y, 0, p) : 0))
  const titleStyle = useTitleStyle(progress, named, TITLE, true)
  // On the way it keeps the lines it has where it is going: the panel's, or the row's.
  const titleText = !named ? title : leaving ? named.text : (lines ?? title)
  const broken = named !== null && (leaving || lines !== null)

  const finishDrag = (zone: Zone, dropped: Box) => {
    switch (zone.action) {
      case 'max':
        ws.maximise(panelRef)
        break
      case 'dockRight':
        ws.dockRight(panelRef)
        ws.announce(t('panel.said.dockedRight', { title }))
        break
      case 'beside':
        ws.dockBeside(panelRef, zone.target)
        ws.announce(t('panel.said.dockedBeside', { title }))
        break
      case 'stack':
        ws.stackBelow(panelRef, zone.target)
        ws.announce(t('panel.said.stacked', { title }))
        break
      case 'float':
        if (mode === 'max') ws.maximise(null)
        ws.float(panelRef, dropped)
        break
    }
  }

  const onHeaderPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (mode === 'side' || event.button !== 0) return
    if ((event.target as Element).closest('button, a, input, [role="menu"]')) return
    const startX = event.clientX
    const startY = event.clientY
    let started = false
    let zone: Zone = { action: 'float' }
    // Out of the dock (or out of maximised) it takes its floating size at once, the pointer
    // keeping its place along the header: what is under the pointer is what a floating drop
    // leaves, and a drop in a zone lands on the preview, which shows the real result.
    const size = mode === 'float' ? box : { w: Math.min(560, box.w), h: Math.min(640, box.h) }
    const along = box.w > 0 ? (startX - box.x) / box.w : 0
    const startBox = { x: startX - along * size.w, y: box.y, w: size.w, h: size.h }
    let shown = startBox
    const onMove = (move: PointerEvent) => {
      const dx = move.clientX - startX
      const dy = move.clientY - startY
      if (!started && Math.hypot(dx, dy) < DRAG_START) return
      started = true
      shown = keepInside({ ...startBox, x: startBox.x + dx, y: startBox.y + dy }, viewport)
      setDrag(shown)
      zone = zoneAt(ws.layout, viewport, panelRef, move.clientX, move.clientY)
      ws.previewDrop(panelRef, zone)
    }
    const end = (apply: boolean) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKey, true)
      ws.previewDrop(panelRef, null)
      if (started && apply) finishDrag(zone, shown)
      setDrag(null)
    }
    const onUp = () => end(true)
    // Esc during a drag puts it back.
    const onKey = (key: globalThis.KeyboardEvent) => {
      if (key.key !== 'Escape') return
      key.preventDefault()
      key.stopPropagation()
      end(false)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', onKey, true)
  }

  const toggleMaximise = () => ws.maximise(maximised ? null : panelRef)

  /** Move or resize with the keyboard (§3.6): arrows, Shift for 64 px, D/B/S/F, Enter or Esc. */
  const onKeyboardMode = (event: KeyboardEvent<HTMLElement>) => {
    const step = event.shiftKey ? 64 : 16
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const key = event.key.toLowerCase()
    const others = where.columns.flatMap((entry) => entry.refs).filter((ref) => ref !== panelRef)
    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setKeyboard(null)
      ws.announce(t('panel.said.done'))
      return
    }
    if (arrows[event.key]) {
      event.preventDefault()
      const [dx, dy] = arrows[event.key]
      // A docked or maximised panel floats first, at the floating size, where it is.
      const start =
        mode === 'float' ? box : { ...box, w: Math.min(560, box.w), h: Math.min(640, box.h) }
      if (keyboard === 'resize' && mode === 'dock' && column !== null) {
        ws.resizeColumn(column, box.w - dx)
        ws.announce(t('panel.said.width', { width: box.w - dx }))
      } else if (keyboard === 'resize') {
        const next = keepInside({ ...start, w: start.w + dx, h: start.h + dy }, viewport)
        if (mode === 'float') ws.moveFloat(panelRef, next)
        else ws.float(panelRef, next)
        ws.announce(t('panel.said.size', { width: next.w, height: next.h }))
      } else {
        const next = keepInside({ ...start, x: start.x + dx, y: start.y + dy }, viewport)
        if (mode === 'float') ws.moveFloat(panelRef, next)
        else ws.float(panelRef, next)
        ws.announce(t('panel.said.floating', { width: next.w, height: next.h }))
      }
      return
    }
    const stackTarget = others.find((ref) => canStackBelow(where, panelRef, ref))
    if (key === 'd') {
      ws.dockRight(panelRef)
      ws.announce(t('panel.said.dockedRight', { title }))
    } else if (key === 'b' && others[0]) {
      ws.dockBeside(panelRef, others[0])
      ws.announce(t('panel.said.dockedBeside', { title }))
    } else if (key === 's' && stackTarget) {
      ws.stackBelow(panelRef, stackTarget)
      ws.announce(t('panel.said.stacked', { title }))
    } else if (key === 'f') {
      ws.float(panelRef)
      ws.announce(t('panel.said.floatingNamed', { title }))
    } else return
    event.preventDefault()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (keyboard) {
      onKeyboardMode(event)
      return
    }
    if (event.key !== 'Escape' || event.defaultPrevented) return
    const target = event.target as HTMLElement
    // A dialog or menu inside the panel handles its own Esc.
    if (target.closest('dialog, [role="menu"]')) return
    // In a field with text, Esc leaves the field first.
    if (
      (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
      target.value
    ) {
      event.preventDefault()
      document.getElementById(titleId)?.focus()
      return
    }
    event.preventDefault()
    if (mode === 'max') ws.maximise(null)
    else if (mode !== 'side') ws.close(panelRef)
  }

  const docked = where.columns.flatMap((entry) => entry.refs).filter((ref) => ref !== panelRef)
  const titleOf = (ref: PanelRef) => cachedPanelInfo(ref)?.title ?? t('panel.untitled')
  const entries: MenuEntry[] = [
    ...(cvUrl
      ? [
          {
            label: t('activity.openOnCv'),
            icon: 'openInNew' as const,
            onSelect: () => openOutside(cvUrl),
          },
        ]
      : []),
    {
      label: t('panel.copyLink'),
      icon: 'link',
      onSelect: () => {
        void navigator.clipboard
          ?.writeText(linkTo(panelRef))
          .then(() => snack(t('panel.linkCopied')))
          .catch(() => snack(t('panel.linkNotCopied')))
      },
    },
    ...(mode === 'side'
      ? []
      : ([
          { separator: true },
          { heading: t('panel.menuPanel') },
          ...(mode !== 'dock' || where.columns.at(-1)?.refs.includes(panelRef) === false
            ? [
                {
                  label: t('panel.dockRight'),
                  icon: 'dockToRight',
                  onSelect: () => ws.dockRight(panelRef),
                },
              ]
            : []),
          ...docked.map((ref) => ({
            label: t('panel.dockBeside', { title: titleOf(ref) }),
            icon: 'dockToLeft' as const,
            onSelect: () => ws.dockBeside(panelRef, ref),
          })),
          ...docked
            .filter((ref) => canStackBelow(where, panelRef, ref))
            .map((ref) => ({
              label: t('panel.stackBelow', { title: titleOf(ref) }),
              icon: 'viewAgenda' as const,
              onSelect: () => ws.stackBelow(panelRef, ref),
            })),
          ...(mode !== 'float'
            ? [
                {
                  label: t('panel.float'),
                  icon: 'pictureInPictureAlt',
                  onSelect: () => ws.float(panelRef),
                },
              ]
            : []),
          {
            label: t('panel.moveKeyboard'),
            icon: 'openWith',
            onSelect: () => {
              setKeyboard('move')
              ws.announce(t('panel.said.moveHelp', { title }))
              section.current?.focus()
            },
          },
          {
            label: t('panel.resizeKeyboard'),
            icon: 'aspectRatio',
            onSelect: () => {
              setKeyboard('resize')
              ws.announce(t('panel.said.resizeHelp', { title }))
              section.current?.focus()
            },
          },
        ] as MenuEntry[])),
    { separator: true },
    { label: t('panel.minimise'), icon: 'minimize', onSelect: () => ws.minimise(panelRef) },
    {
      label: maximised ? t('panel.restore') : t('panel.maximise'),
      icon: maximised ? 'closeFullscreen' : 'openInFull',
      onSelect: toggleMaximise,
    },
    { label: t('common.close'), icon: 'close', onSelect: () => ws.close(panelRef) },
  ]

  return (
    <m.section
      ref={section}
      role="region"
      aria-labelledby={titleId}
      data-panel={panelRef}
      tabIndex={-1}
      // In the dock, under the maximised one.
      inert={mode === 'dock' && where.maximised !== null}
      className={`fixed rounded-xl outline-none ${
        mode === 'float' || mode === 'max' ? 'cp-panel--raised' : ''
      } ${keyboard ? 'cp-panel--keyboard' : ''}`}
      style={{ left, top, width, height, opacity, zIndex: drag ? 40 : z }}
      onFocusCapture={() => ws.touch(panelRef)}
      onPointerDownCapture={() => ws.touch(panelRef)}
      onKeyDown={onKeyDown}
    >
      {/* The moving box: its fill and corners go from the row's to the panel's, and what is on it
          is cut at its edges. */}
      <m.div className="absolute inset-0 overflow-hidden" style={{ backgroundColor, borderRadius }}>
        {source && <SourceCopy source={source} opacity={copyShown} />}
        {/* The size it will have, not the box's as it moves: nothing in it is laid out again. */}
        <m.div
          className="relative flex flex-col"
          style={{ width: fullBox.w, height: fullBox.h, y: around }}
        >
          {/* The handle is the whole top, the title too: it looks like a title bar, and dragging it used
              to select the page's text instead. */}
          <div
            className={`relative flex flex-none flex-col rounded-t-xl ${
              mode === 'side' ? '' : 'cursor-grab touch-none select-none active:cursor-grabbing'
            }`}
            onPointerDown={onHeaderPointerDown}
            onDoubleClick={(event) => {
              if (mode === 'side' || (event.target as Element).closest('button, a')) return
              toggleMaximise()
            }}
          >
            <m.div
              key={ws.flashes[panelRef] ?? 0}
              aria-hidden="true"
              className="absolute inset-0 rounded-t-xl"
              initial={{
                backgroundColor: ws.flashes[panelRef]
                  ? 'var(--color-primary-container)'
                  : 'rgba(0,0,0,0)',
              }}
              animate={{ backgroundColor: 'rgba(0,0,0,0)' }}
              transition={springs.effectsSlow}
            />
            <m.div
              // As wide as the box is now: its buttons stay at the edge as it moves.
              style={{ opacity: shown, width }}
              className="relative flex h-14 items-center gap-1 pr-1 pl-4"
            >
              {previous && (
                <IconButton
                  icon="arrowBack"
                  label={t('panel.backTo', { title: titleOf(previous) })}
                  className="-ml-3"
                  onClick={() => ws.back(panelRef)}
                />
              )}
              {look ? (
                <span
                  className={`flex items-center gap-1.5 rounded-full bg-surface-container-high py-0.5 pr-2.5 text-label-m ${
                    look.tone === null ? 'pl-2.5' : 'pl-0.5'
                  }`}
                >
                  {look.tone !== null && <CourseAvatar look={look} size={20} bare />}
                  <span className="max-w-24 truncate">{look.short}</span>
                </span>
              ) : (
                <Icon name={kindIcon} size={20} className="text-on-surface-variant" />
              )}
              <span className="ml-1 min-w-0 flex-1 truncate text-label-m text-on-surface-variant">
                {/* Notifications are their own kind: said once, as the title. */}
                {kindLabel !== title && kindLabel}
              </span>
              <MenuButton label={t('panel.more', { title })} entries={entries} />
              <IconButton
                icon={maximised ? 'closeFullscreen' : 'openInFull'}
                label={maximised ? t('panel.restore') : t('panel.maximise')}
                onClick={toggleMaximise}
              />
              <IconButton
                icon="minimize"
                label={t('panel.minimise')}
                onClick={() => ws.minimise(panelRef)}
              />
              <IconButton
                icon="close"
                label={t('panel.closeNamed', { title })}
                onClick={() => ws.close(panelRef)}
              />
            </m.div>
            <m.h2
              ref={heading}
              id={titleId}
              tabIndex={-1}
              className="m-0 line-clamp-2 px-6 pb-3 text-title-l outline-none focus-visible:underline"
              style={{
                ...titleStyle,
                opacity: named ? 1 : shown,
                originX: `${TITLE.x}px`,
                originY: `${TITLE.y - 56}px`,
                ...(broken
                  ? linesOf(leaving ? named : { ...TITLE, lines: null }, TITLE, 2 * TITLE.x)
                  : {}),
              }}
            >
              {titleText}
            </m.h2>
          </div>
          <m.div style={{ opacity: shown }} className="flex min-h-0 flex-1 flex-col">
            <m.div
              key={panelRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-1 pb-6"
              initial={{ opacity: panelRef !== firstRef ? 0 : 1 }}
              animate={{ opacity: 1 }}
              transition={springs.effectsFast}
            >
              {content ? (
                <ActivityView
                  panelRef={panelRef}
                  frame="panel"
                  known={known}
                  onGone={() => ws.close(panelRef)}
                />
              ) : (
                known
              )}
            </m.div>
          </m.div>
        </m.div>
      </m.div>
      {keyboard && (
        <p className="pointer-events-none absolute inset-x-4 bottom-4 m-0 rounded-md bg-inverse-surface px-3 py-2 text-body-s text-inverse-on-surface">
          {keyboard === 'move' ? t('panel.moveHint') : t('panel.resizeHint')}
        </p>
      )}
      {mode === 'dock' && column !== null && <ColumnResize column={column} width={box.w} />}
      {mode === 'float' && <FloatResize panelRef={panelRef} box={box} />}
    </m.section>
  )
}

/** A docked column's left edge: drag to resize (snaps to 480 px within 16 px). */
function ColumnResize({ column, width }: { column: number; width: number }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('panel.resizeEdge')}
      className="cp-resize-edge absolute top-6 bottom-6 -left-3 w-3 cursor-col-resize touch-none"
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.preventDefault()
        const startX = event.clientX
        const onMove = (move: PointerEvent) =>
          ws.resizeColumn(column, width + startX - move.clientX)
        const onUp = () => {
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onUp)
        }
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
      }}
    />
  )
}

const EDGES = [
  { edge: 'n', className: 'top-0 left-6 right-6 h-2 -translate-y-1 cursor-ns-resize' },
  { edge: 's', className: 'bottom-0 left-6 right-6 h-2 translate-y-1 cursor-ns-resize' },
  { edge: 'w', className: 'left-0 top-6 bottom-6 w-2 -translate-x-1 cursor-ew-resize' },
  { edge: 'e', className: 'right-0 top-6 bottom-6 w-2 translate-x-1 cursor-ew-resize' },
  { edge: 'nw', className: 'top-0 left-0 size-5 -translate-1 cursor-nwse-resize' },
  { edge: 'ne', className: 'top-0 right-0 size-5 translate-x-1 -translate-y-1 cursor-nesw-resize' },
  {
    edge: 'sw',
    className: 'bottom-0 left-0 size-5 -translate-x-1 translate-y-1 cursor-nesw-resize',
  },
  { edge: 'se', className: 'bottom-0 right-0 size-5 translate-1 cursor-nwse-resize' },
] as const

/** A floating panel's edges and corners: drag to resize (at least 360 × 280). */
function FloatResize({ panelRef, box }: { panelRef: PanelRef; box: Box }) {
  const ws = useWorkspace()
  return (
    <>
      {EDGES.map(({ edge, className }) => (
        <div
          key={edge}
          aria-hidden="true"
          className={`absolute touch-none ${className}`}
          onPointerDown={(event) => {
            if (event.button !== 0) return
            event.preventDefault()
            const startX = event.clientX
            const startY = event.clientY
            const onMove = (move: PointerEvent) => {
              const dx = move.clientX - startX
              const dy = move.clientY - startY
              let { x, y, w, h } = box
              if (edge.includes('e')) w = Math.max(360, box.w + dx)
              if (edge.includes('s')) h = Math.max(280, box.h + dy)
              if (edge.includes('w')) {
                w = Math.max(360, box.w - dx)
                x = box.x + box.w - w
              }
              if (edge.includes('n')) {
                h = Math.max(280, box.h - dy)
                y = box.y + box.h - h
              }
              const snapped = Math.abs(w - 480) <= 16 ? 480 : w
              ws.moveFloat(panelRef, {
                x: edge.includes('w') ? x + w - snapped : x,
                y,
                w: snapped,
                h,
              })
            }
            const onUp = () => {
              window.removeEventListener('pointermove', onMove)
              window.removeEventListener('pointerup', onUp)
            }
            window.addEventListener('pointermove', onMove)
            window.addEventListener('pointerup', onUp)
          }}
        />
      ))}
    </>
  )
}
