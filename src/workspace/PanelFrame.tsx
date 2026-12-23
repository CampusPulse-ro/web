import { m, usePresence } from 'motion/react'
import {
  startTransition,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityView } from '../activities/ActivityViewLazy'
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
import { springs } from '../design/motion'
import { panelTitleId, useWorkspace } from './context'
import { zoneAt, type Zone } from './geometry'
import { canStackBelow, keepInside, type Box } from './layout'
import { glideOffset } from './pagePlace'
import { useViewport } from './viewport'

export type PanelMode = 'dock' | 'float' | 'max' | 'side'

/** How far the pointer moves before a press on the header becomes a drag. */
const DRAG_START = 4

/** The panel's address: the current page with this panel open (Copy link). */
function linkTo(ref: PanelRef) {
  const url = new URL(window.location.href)
  url.searchParams.set('open', ref)
  return url.toString()
}

const rectBox = (rect: DOMRect): Box => ({
  x: rect.left,
  y: rect.top,
  w: rect.width,
  h: rect.height,
})

/** The rectangle of the row a panel came from, when it is on screen: where the row will be once
 * the page has stopped gliding. */
function rowBoxOf(ref: PanelRef): Box | null {
  const row = document.querySelector(`[data-panel-origin="${CSS.escape(ref)}"]`)
  const rect = row?.getBoundingClientRect()
  if (!rect || rect.width === 0 || rect.bottom <= 0 || rect.top >= window.innerHeight) return null
  const glide = row?.closest('main') ? glideOffset() : { x: 0, y: 0 }
  return { x: rect.left - glide.x, y: rect.top - glide.y, w: rect.width, h: rect.height }
}

/** The panel's flight to and from its row: quicker than the page's springs, no overshoot. */
const PANEL_FLIGHT = {
  type: 'spring',
  stiffness: 620,
  damping: 2 * 0.92 * Math.sqrt(620),
  mass: 1,
} as const

/**
 * A workspace panel (`courses-ux/03` §3.4): a labelled region with a 56 px header (course chip,
 * kind, ⋮, maximise, minimise, close) that is also its drag handle, the activity's name as its
 * title, and the activity view scrolling below. Non-modal: the page and the other panels stay
 * usable. Opened from a row, the row's rectangle grows into the whole panel in one motion and the
 * content fades in as it lands; without one it slides in from the right. Closing shrinks the whole
 * panel back into its row (where the row is once the page has its new width) when it is on screen.
 * Reduced motion: it fades.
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

  // Opened from a row (or a shelf chip): that rectangle flies into the header.
  const [origin] = useState(() => (mode === 'side' || reduced ? null : ws.takeOrigin(panelRef)))
  const [flyingIn, setFlyingIn] = useState(origin !== null)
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

  const title =
    info?.title ?? (panelRef.startsWith('cm:') ? t('panel.activity') : t('panel.untitled'))
  const { kind: kindLabel, icon: kindIcon, course } = usePanelHead(info)
  const look = course ? looks(course) : null
  const cvUrl = info?.kind === 'cv' ? info.cvUrl : null
  const where = ws.layout
  // Not `mode`: a maximised side sheet is still a side sheet (#203).
  const maximised = where.maximised === panelRef

  // Leaving: back to its row, into the shelf, or out to the right (a fade under reduced motion).
  const exit = !isPresent && !reduced && mode !== 'side' ? ws.exitTo(panelRef) : null
  const fullBox = drag ?? box
  // One object both ways: the row's rectangle grows into the whole panel, and the whole panel
  // shrinks back into its row (the panel's own surface and content hide under it meanwhile).
  const flight =
    exit?.to === 'row'
      ? { from: fullBox, to: exit.box, back: true }
      : flyingIn && origin
        ? { from: rectBox(origin.rect), to: fullBox, back: false }
        : null
  const landed = !flyingIn && !(exit?.to === 'row')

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
            onSelect: () => window.open(cvUrl, '_blank', 'noopener,noreferrer'),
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

  const place = { left: fullBox.x, top: fullBox.y, width: fullBox.w, height: fullBox.h }
  const slideFrom = { ...place, left: viewport.w + 16 }
  const exitTarget =
    exit?.to === 'row'
      ? { opacity: 1, transition: { duration: 0 } }
      : exit?.to === 'shelf'
        ? {
            left: exit.box.x,
            top: exit.box.y,
            width: exit.box.w,
            height: exit.box.h,
            opacity: 0,
            transition: { ...springs.spatialDefault, opacity: springs.effectsDefault },
          }
        : reduced || mode === 'side'
          ? { opacity: 0, transition: springs.effectsFast }
          : { ...slideFrom, transition: springs.effectsDefault }

  return (
    <>
      <m.section
        ref={section}
        role="region"
        aria-labelledby={titleId}
        data-panel={panelRef}
        tabIndex={-1}
        className={`fixed flex flex-col rounded-xl outline-none ${
          mode === 'float' || mode === 'max' ? 'cp-panel--raised' : ''
        } ${keyboard ? 'cp-panel--keyboard' : ''}`}
        style={{ zIndex: drag ? 40 : z }}
        initial={origin ? place : reduced || mode === 'side' ? { ...place, opacity: 0 } : slideFrom}
        animate={{ ...place, opacity: 1 }}
        exit={exitTarget}
        transition={
          drag
            ? // It follows the pointer; leaving the dock, it eases to its floating size.
              reduced
              ? { duration: 0 }
              : {
                  default: { duration: 0 },
                  width: springs.spatialFast,
                  height: springs.spatialFast,
                }
            : reduced
              ? { default: { duration: 0 }, opacity: { duration: 0.15 } }
              : springs.spatialDefault
        }
        onFocusCapture={() => ws.touch(panelRef)}
        onPointerDownCapture={() => ws.touch(panelRef)}
        onKeyDown={onKeyDown}
        onAnimationComplete={() => {
          if (!isPresent && exit?.to !== 'row') safeToRemove?.()
        }}
      >
        {/* the surface: under the flight while it flies (the same colour where they meet) */}
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-xl bg-surface-container-low"
          style={{ opacity: landed ? 1 : 0 }}
        />
        <m.div
          className="relative flex min-h-0 flex-1 flex-col"
          initial={{ opacity: origin ? 0 : 1 }}
          animate={{ opacity: landed && exit?.to !== 'shelf' ? 1 : 0 }}
          transition={landed ? springs.effectsFast : { duration: 0 }}
        >
          <div className="relative flex flex-none flex-col rounded-t-xl">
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
            <div
              className={`relative flex h-14 items-center gap-1 pr-1 pl-4 ${
                mode === 'side' ? '' : 'cursor-grab touch-none select-none active:cursor-grabbing'
              }`}
              onPointerDown={onHeaderPointerDown}
              onDoubleClick={(event) => {
                if (mode === 'side' || (event.target as Element).closest('button, a')) return
                toggleMaximise()
              }}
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
                {kindLabel}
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
            </div>
            <h2
              id={titleId}
              tabIndex={-1}
              className="m-0 line-clamp-2 px-6 pb-3 text-title-l outline-none focus-visible:underline"
            >
              {title}
            </h2>
          </div>
          <m.div
            key={panelRef}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-1 pb-6"
            initial={{ opacity: origin || panelRef !== firstRef ? 0 : 1 }}
            animate={{ opacity: landed ? 1 : 0 }}
            transition={landed ? springs.effectsFast : { duration: 0 }}
          >
            {content && (
              <ActivityView panelRef={panelRef} frame="panel" onGone={() => ws.close(panelRef)} />
            )}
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

      {flight && (
        <m.div
          aria-hidden="true"
          className="pointer-events-none fixed overflow-hidden"
          style={{ zIndex: 45 }}
          initial={{
            left: flight.from.x,
            top: flight.from.y,
            width: flight.from.w,
            height: flight.from.h,
            borderRadius: flight.back ? 28 : 20,
            backgroundColor: flight.back
              ? 'var(--color-surface-container-low)'
              : 'var(--color-surface-container)',
          }}
          // Back to its row: where the row is when the flight starts, measured after this commit
          // (closing a docked panel widens the page in it; measured at the tap it would be stale).
          variants={{
            land: () => {
              const to = rowBoxOf(panelRef) ?? flight.to
              return {
                left: to.x,
                top: to.y,
                width: to.w,
                height: to.h,
                borderRadius: 20,
                backgroundColor: 'var(--color-surface-container)',
              }
            },
          }}
          animate={
            flight.back
              ? 'land'
              : {
                  left: flight.to.x,
                  top: flight.to.y,
                  width: flight.to.w,
                  height: flight.to.h,
                  borderRadius: 28,
                  backgroundColor: 'var(--color-surface-container-low)',
                }
          }
          transition={PANEL_FLIGHT}
          onAnimationComplete={() => {
            if (flight.back) safeToRemove?.()
            else setFlyingIn(false)
          }}
        >
          <m.span
            className="absolute top-0 left-0 line-clamp-2 px-4 py-4 text-body-l"
            style={{ width: flight.back ? flight.to.w : flight.from.w }}
            initial={{ opacity: flight.back ? 0 : 1 }}
            animate={{ opacity: flight.back ? 1 : 0 }}
            transition={flight.back ? { duration: 0.14, delay: 0.1 } : { duration: 0.1 }}
          >
            {title}
          </m.span>
          <m.span
            className="absolute top-14 left-0 line-clamp-2 px-6 text-title-l"
            style={{ width: flight.back ? flight.from.w : flight.to.w }}
            initial={{ opacity: flight.back ? 1 : 0 }}
            animate={{ opacity: flight.back ? 0 : 1 }}
            transition={flight.back ? { duration: 0.08 } : { duration: 0.14, delay: 0.08 }}
          >
            {title}
          </m.span>
        </m.div>
      )}
    </>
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
