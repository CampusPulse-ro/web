import { AnimatePresence, m } from 'motion/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityView } from '../activities/ActivityViewLazy'
import { cachedPanelInfo, usePanelInfo } from '../activities/info'
import { usePanelHead } from '../activities/panelHead'
import { useSending } from '../activities/assign/send'
import { parseRef, type PanelRef } from '../activities/refs'
import { Icon } from '../components/Icon'
import { IconButton } from '../components/IconButton'
import { MenuButton } from '../components/Menu'
import { LoadingIndicator } from '../components/Shape'
import { useSnackbar } from '../components/snackbarContext'
import { useModalDialog } from '../components/useModalDialog'
import { useReducedMotion } from '../design/media'
import { springs } from '../design/motion'
import { panelTitleId, useWorkspace } from './context'
import { columnBoxes, DIVIDER, placePanels } from './geometry'
import { dockWidth, GUTTER, refsOf, type Box } from './layout'
import { PanelFrame } from './PanelFrame'
import { useKeyboardInset, useViewport } from './viewport'

/**
 * The workspace's panels, by window class (`courses-ux/03` §3.2): expanded windows dock, stack,
 * float and maximise them beside the page, with a shelf for minimised ones; medium windows show
 * one at a time as a side sheet; the phone pushes each as a full screen. Rendered by the app
 * frame after the page.
 */
export function Workspace() {
  const ws = useWorkspace()
  useCycleKeys()
  if (ws.windowClass === 'compact') return <PhoneScreens />
  if (ws.windowClass === 'medium') return <SideSheet />
  return <Dock />
}

function Dock() {
  const ws = useWorkspace()
  const viewport = useViewport()
  const reduced = useReducedMotion()
  const placed = placePanels(ws.layout, viewport)
  const boxes = columnBoxes(ws.layout, viewport)
  return (
    <>
      <AnimatePresence>
        {placed.map((panel) => (
          <PanelFrame
            key={ws.frameKey(panel.ref)}
            panelRef={panel.ref}
            box={panel.box}
            mode={panel.mode}
            column={panel.column}
            z={panel.z}
          />
        ))}
      </AnimatePresence>
      {ws.layout.columns.map((column, index) =>
        column.refs.length === 2 && boxes[index] ? (
          <StackDivider
            key={column.refs.join()}
            index={index}
            box={boxes[index]}
            split={column.split}
          />
        ) : null,
      )}
      <AnimatePresence>
        {ws.snap && (
          <m.div
            key="snap"
            aria-hidden="true"
            className="pointer-events-none fixed z-39 rounded-xl border-2 border-primary bg-primary-container/24"
            initial={{ opacity: 0, ...boxStyle(ws.snap) }}
            animate={{ opacity: 1, ...boxStyle(ws.snap) }}
            exit={{ opacity: 0 }}
            transition={
              reduced ? { duration: 0 } : { ...springs.spatialFast, opacity: springs.effectsFast }
            }
          />
        )}
      </AnimatePresence>
      <Shelf
        refs={ws.layout.minimised.map((item) => item.ref)}
        right={dockWidth(ws.layout) + GUTTER}
      />
    </>
  )
}

const boxStyle = (box: Box) => ({ left: box.x, top: box.y, width: box.w, height: box.h })

/** Between two stacked panels: drag (or arrow keys) to share the column's height. */
function StackDivider({ index, box, split }: { index: number; box: Box; split: number }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const top = box.y + Math.round((box.h - DIVIDER) * split)
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={t('panel.divider')}
      aria-valuenow={Math.round(split * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      tabIndex={0}
      className="cp-stack-divider fixed z-26 cursor-row-resize touch-none outline-none"
      style={{ left: box.x + 24, width: box.w - 48, top, height: DIVIDER }}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowUp' ? -0.05 : event.key === 'ArrowDown' ? 0.05 : 0
        if (!step) return
        event.preventDefault()
        ws.setSplit(index, split + step, box.h)
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.preventDefault()
        const onMove = (move: PointerEvent) =>
          ws.setSplit(index, (move.clientY - box.y) / (box.h - DIVIDER), box.h)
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

/** The most recently focused of `refs`. */
function newest(refs: PanelRef[], lastFocus: (ref: PanelRef) => number): PanelRef | null {
  return refs.reduce<PanelRef | null>(
    (best, ref) => (best === null || lastFocus(ref) > lastFocus(best) ? ref : best),
    null,
  )
}

/**
 * Medium windows (641–1023 px): no room to work beside a panel, so one shows at a time as a
 * modal side sheet (the page inert, focus trapped); the others wait on the shelf. Maximise fills
 * the window.
 */
function SideSheet() {
  const ws = useWorkspace()
  const minimised = new Set(ws.layout.minimised.map((item) => item.ref))
  const open = refsOf(ws.layout).filter((ref) => !minimised.has(ref))
  const shown = newest(open, ws.lastFocus)
  const waiting = refsOf(ws.layout).filter((ref) => ref !== shown)
  return (
    <>
      <AnimatePresence>{shown && <SidePanel key={shown} panelRef={shown} />}</AnimatePresence>
      <Shelf refs={waiting} right={GUTTER} />
    </>
  )
}

function SidePanel({ panelRef }: { panelRef: PanelRef }) {
  const ws = useWorkspace()
  const viewport = useViewport()
  const maximised = ws.layout.maximised === panelRef
  const { dialogProps } = useModalDialog({
    // Esc: a maximised one goes back to its size first, as on wider windows (#203).
    onClose: () => (maximised ? ws.maximise(null) : ws.close(panelRef)),
    focusTarget: () => document.getElementById(panelTitleId(panelRef)),
  })
  const width = Math.min(480, viewport.w - 2 * GUTTER)
  const box: Box = maximised
    ? { x: GUTTER, y: GUTTER, w: viewport.w - 2 * GUTTER, h: viewport.h - 2 * GUTTER }
    : { x: viewport.w - GUTTER - width, y: GUTTER, w: width, h: viewport.h - 2 * GUTTER }
  return (
    <dialog {...dialogProps}>
      <m.div
        aria-hidden="true"
        className="cp-scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.45 }}
        exit={{ opacity: 0 }}
        transition={springs.effectsDefault}
        onClick={() => ws.close(panelRef)}
      />
      <PanelFrame panelRef={panelRef} box={box} mode="side" column={null} z={1} />
    </dialog>
  )
}

/**
 * Minimised panels (`courses-ux/03` §3.3): chips at the bottom right of the page area, never
 * over the dock. A chip restores its panel; its ✕ closes it. Past four, the rest are in a menu.
 */
function Shelf({ refs, right }: { refs: PanelRef[]; right: number }) {
  const { t } = useTranslation()
  if (refs.length === 0) return null
  const shown = refs.length > 4 ? refs.slice(0, 3) : refs
  const more = refs.length > 4 ? refs.slice(3) : []
  return (
    <nav
      aria-label={t('panel.shelf')}
      data-shelf=""
      className="fixed bottom-4 z-32 flex max-w-[calc(100vw-128px)] flex-wrap-reverse justify-end gap-2"
      style={{ right }}
    >
      {shown.map((ref) => (
        <ShelfChip key={ref} panelRef={ref} />
      ))}
      {more.length > 0 && (
        <MoreChips refs={more} label={t('panel.moreMinimised', { count: more.length })} />
      )}
    </nav>
  )
}

function ShelfChip({ panelRef }: { panelRef: PanelRef }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const { info } = usePanelInfo(panelRef)
  const parsed = parseRef(panelRef)
  // A hand-in keeps going while minimised: the chip shows how far it has got (spec 05 §5.7).
  const sending = useSending(parsed?.kind === 'cm' ? parsed.cmid : -1)
  const live =
    sending.phase === 'uploading'
      ? t('panel.chipUploading', {
          percent: sending.total ? Math.round((sending.loaded / sending.total) * 100) : 0,
        })
      : sending.phase === 'handing' || sending.phase === 'checking'
        ? t('panel.chipHandingIn')
        : sending.phase === 'done'
          ? t('panel.chipDone')
          : sending.phase === 'failed'
            ? t('panel.chipFailed')
            : null
  const title =
    info?.title ?? (panelRef.startsWith('cm:') ? t('panel.activity') : t('panel.untitled'))
  const { icon } = usePanelHead(info)
  return (
    <m.div
      layout
      className="flex h-12 items-center rounded-lg bg-surface-container-high shadow-elevation-2"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ ...springs.spatialFast, opacity: springs.effectsFast }}
    >
      <button
        type="button"
        data-shelf-chip={panelRef}
        className="cp-state flex h-full max-w-56 min-w-0 items-center gap-2 rounded-l-lg pr-1 pl-3 text-label-l"
        onClick={() => ws.focus(panelRef)}
        aria-label={
          live
            ? `${t('panel.restoreNamed', { title })}, ${live}`
            : t('panel.restoreNamed', { title })
        }
      >
        {live && (sending.phase === 'uploading' || sending.phase === 'handing') ? (
          <LoadingIndicator contained={false} size={18} />
        ) : (
          <Icon name={icon} size={18} className="text-on-surface-variant" />
        )}
        <span className="flex min-w-0 flex-col items-start">
          <span className="max-w-full truncate">{title}</span>
          {live && (
            <span
              className={`text-label-s ${sending.phase === 'failed' ? 'text-error' : 'text-primary'}`}
            >
              {live}
            </span>
          )}
        </span>
      </button>
      <IconButton
        icon="close"
        label={t('panel.closeNamed', { title })}
        className="mr-1 scale-90"
        onClick={() => ws.close(panelRef)}
      />
    </m.div>
  )
}

function MoreChips({ refs, label }: { refs: PanelRef[]; label: string }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const untitled = t('panel.untitled')
  return (
    <div className="flex h-12 items-center rounded-lg bg-surface-container-high px-1 shadow-elevation-2">
      <span aria-hidden="true" className="pl-2 text-label-l">
        {`+${refs.length}`}
      </span>
      <MenuButton
        label={label}
        icon="keyboardArrowDown"
        entries={refs.map((ref) => ({
          label: cachedPanelInfo(ref)?.title ?? untitled,
          icon: 'openInFull' as const,
          onSelect: () => ws.focus(ref),
        }))}
      />
    </div>
  )
}

/**
 * The phone (`courses-ux/03` §3.10): an opened activity is a screen of its own, pushed over the
 * page with a container transform from the tapped row; Back (the arrow or the system's) closes
 * it. The page behind is inert meanwhile.
 */
function PhoneScreens() {
  const ws = useWorkspace()
  const open = refsOf(ws.layout)
  const top = newest(open, ws.lastFocus)
  const any = top !== null
  useEffect(() => {
    if (!any) return
    const behind = [document.getElementById('main'), document.querySelector('.cp-navbar')].filter(
      (element): element is HTMLElement => element instanceof HTMLElement,
    )
    for (const element of behind) element.inert = true
    return () => {
      for (const element of behind) element.inert = false
    }
  }, [any])
  return <AnimatePresence>{top && <PhoneScreen key={top} panelRef={top} />}</AnimatePresence>
}

function PhoneScreen({ panelRef }: { panelRef: PanelRef }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const reduced = useReducedMotion()
  const snack = useSnackbar()
  const { info } = usePanelInfo(panelRef)
  const [origin] = useState(() => (reduced ? null : ws.takeOrigin(panelRef)))
  const { kind } = usePanelHead(info)
  const cvUrl = info?.kind === 'cv' ? info.cvUrl : null
  // The screen ends at the on-screen keyboard, so a composer at its foot stays in sight (#101).
  const keyboard = useKeyboardInset()
  const titleId = panelTitleId(panelRef)
  const row = origin?.source.box
  const from = row
    ? `inset(${row.y}px ${window.innerWidth - row.x - row.w}px ${window.innerHeight - row.y - row.h}px ${row.x}px round 20px)`
    : null
  return (
    <m.div
      role="dialog"
      aria-modal="true"
      // Named by the kind in the app bar and the view's own heading; the kind alone while the
      // view is still loading (the heading isn't there yet).
      aria-labelledby={`${titleId}-kind ${titleId}`}
      data-activity-frame=""
      className="fixed inset-0 z-30 overflow-y-auto overscroll-contain bg-surface"
      style={keyboard ? { bottom: keyboard } : undefined}
      initial={
        from
          ? { clipPath: from, backgroundColor: 'var(--color-surface-container)' }
          : { opacity: 0 }
      }
      animate={{
        clipPath: 'inset(0px 0px 0px 0px round 0px)',
        backgroundColor: 'var(--color-surface)',
        opacity: 1,
      }}
      exit={{ opacity: 0, transition: springs.effectsFast }}
      transition={{
        clipPath: springs.spatialDefault,
        backgroundColor: springs.effectsSlow,
        opacity: springs.effectsDefault,
      }}
    >
      <m.div
        initial={{ opacity: from ? 0 : 1 }}
        animate={{ opacity: 1 }}
        transition={{ ...springs.effectsDefault, delay: from ? 0.07 : 0 }}
      >
        <div className="cp-appbar">
          <IconButton
            icon="arrowBack"
            label={t('common.back')}
            className="ml-1"
            onClick={() => ws.close(panelRef)}
          />
          <span id={`${titleId}-kind`} className="min-w-0 flex-1 truncate px-2 text-title-m">
            {kind || <span className="sr-only">{t('activity.loading')}</span>}
          </span>
          <div className="flex flex-none items-center pr-1">
            <MenuButton
              label={t('panel.moreShort')}
              entries={[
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
                  icon: 'link' as const,
                  onSelect: () => {
                    const url = new URL(window.location.href)
                    url.searchParams.set('open', panelRef)
                    void navigator.clipboard
                      ?.writeText(url.toString())
                      .then(() => snack(t('panel.linkCopied')))
                      .catch(() => snack(t('panel.linkNotCopied')))
                  },
                },
              ]}
            />
          </div>
        </div>
        <div className="px-4 pt-2 pb-10">
          <ActivityView
            panelRef={panelRef}
            frame="screen"
            titleId={titleId}
            onGone={() => ws.close(panelRef)}
          />
        </div>
      </m.div>
    </m.div>
  )
}

/**
 * F6 and Shift+F6 cycle the page, the panels (left to right, then floating ones back to front)
 * and the shelf (`courses-ux/03` §3.6).
 */
function useCycleKeys() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'F6') return
      const stops = [
        document.getElementById('main'),
        ...document.querySelectorAll<HTMLElement>('[data-panel]'),
        document.querySelector<HTMLElement>('[data-shelf]'),
      ].filter((element): element is HTMLElement => element !== null)
      if (stops.length < 2) return
      event.preventDefault()
      const active = document.activeElement
      const at = stops.findIndex((stop) => active && stop.contains(active))
      const next = stops[(at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]
      const ref = next.getAttribute('data-panel')
      const target =
        ref !== null
          ? document.getElementById(panelTitleId(ref as PanelRef))
          : next.hasAttribute('data-shelf')
            ? next.querySelector<HTMLElement>('button')
            : next
      target?.focus({ preventScroll: true })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
