import { AnimatePresence, m, useMotionValue, usePresence, useTransform } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityView } from '../activities/ActivityViewLazy'
import { cachedPanelInfo, usePanelInfo } from '../activities/info'
import { usePanelHead } from '../activities/panelHead'
import { useSending } from '../activities/assign/send'
import { QUIZ_BAR, RunningQuizChip } from '../activities/quiz/RunningQuizChip'
import { useRunningQuiz } from '../activities/quiz/running'
import { OnShowContext } from '../api/onShow'
import { parseRef, type PanelRef } from '../activities/refs'
import { pageTitle } from '../components/arrival'
import { Icon } from '../components/Icon'
import { IconButton } from '../components/IconButton'
import { MenuButton } from '../components/Menu'
import { LoadingIndicator } from '../components/Shape'
import { useSnackbar } from '../components/snackbarContext'
import { useModalDialog } from '../components/useModalDialog'
import { useReducedMotion } from '../design/media'
import { springs } from '../design/motion'
import { panelTitleId, useWorkspace } from './context'
import { colorBetween, copyShownAt, cornersBetween, mix, shownAt, type Source } from './flight'
import { columnBoxes, DIVIDER, placePanels } from './geometry'
import { dockWidth, GUTTER, placeOf, refsOf, type Box } from './layout'
import { PanelFrame } from './PanelFrame'
import { SourceCopy } from './SourceCopy'
import { headingOf, rowTitle, type Heading } from './heading'
import { TitleFlight } from './TitleFlight'
import { useFlight, useGlide } from './useFlight'
import { useKeyboardInset, useViewport } from './viewport'
import { PANE_TITLE } from './usePaneFocus'
import { openOutside } from '../addresses'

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
  const [openedOn] = useState(() => window.location.pathname)
  const { dialogProps } = useModalDialog({
    // Esc: a maximised one goes back to its size first, as on wider windows (#203).
    onClose: () => (maximised ? ws.maximise(null) : ws.close(panelRef)),
    focusTarget: () => document.getElementById(panelTitleId(panelRef)),
    // A link in it led to another page: there, not back to what opened it.
    focusAfter: () =>
      window.location.pathname === openedOn ? null : document.getElementById('main'),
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
  const ws = useWorkspace()
  const open = refsOf(ws.layout)
  // Empty, it stays for its last chip to go, and is a landmark no more.
  const landmark = refs.length > 0 && { 'aria-label': t('panel.shelf'), 'data-shelf': '' }
  const shown = refs.length > 4 ? refs.slice(0, 3) : refs
  const more = refs.length > 4 ? refs.slice(3) : []
  return (
    <nav
      role={landmark ? undefined : 'presentation'}
      {...landmark}
      className="fixed bottom-4 z-32 flex max-w-[calc(100vw-128px)] flex-wrap-reverse justify-end gap-2"
      style={{ right }}
    >
      <OnShowContext value={false}>
        <AnimatePresence initial={false} mode="popLayout" anchorX="right" custom={open}>
          {shown.map((ref) => (
            <ShelfChip key={ref} panelRef={ref} />
          ))}
        </AnimatePresence>
        {more.length > 0 && (
          <MoreChips refs={more} label={t('panel.moreMinimised', { count: more.length })} />
        )}
      </OnShowContext>
    </nav>
  )
}

function ShelfChip({ panelRef, ref }: { panelRef: PanelRef; ref?: Ref<HTMLDivElement> }) {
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
      ref={ref}
      layout
      className="flex h-12 items-center rounded-lg bg-surface-container-high shadow-elevation-2"
      variants={{
        away: { opacity: 0, scale: 0.9 },
        here: { opacity: 1, scale: 1 },
        // Restored, its panel grows out of it: the chip is that panel, and gone at once.
        gone: (open: PanelRef[]) =>
          open.includes(panelRef)
            ? { opacity: 0, transition: { duration: 0 } }
            : { opacity: 0, scale: 0.9, transition: springs.effectsDefault },
      }}
      initial="away"
      animate="here"
      exit="gone"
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
 * page as the tapped row grows into it; Back (the arrow or the system's) runs it back into the
 * row. The page behind is inert meanwhile. The screen it was opened from (the inbox) stays under
 * it as it was, so Back finds its row there.
 */
function PhoneScreens() {
  const ws = useWorkspace()
  const open = refsOf(ws.layout)
  const top = newest(open, ws.lastFocus)
  const under = newest(
    open.filter((ref) => ref !== top),
    ws.lastFocus,
  )
  /** What has been on top: a panel only named in the address isn't loaded until it is. */
  const [seen, setSeen] = useState<PanelRef[]>([])
  if (top && !seen.includes(top)) setSeen([...seen.filter((ref) => open.includes(ref)), top])
  // The one that was on top, and whether it has just closed over this one.
  const [last, setLast] = useState(top)
  const [closed, setClosed] = useState(false)
  if (last !== top) {
    setLast(top)
    setClosed(last !== null && !open.includes(last))
  }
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
  return (
    <AnimatePresence>
      {under && seen.includes(under) && (
        <OnShowContext key={under} value={false}>
          <PhoneScreen panelRef={under} covered />
        </OnShowContext>
      )}
      {top && (
        <OnShowContext key={top} value={true}>
          <PhoneScreen panelRef={top} revealed={closed} />
        </OnShowContext>
      )}
    </AnimatePresence>
  )
}

function PhoneScreen({
  panelRef,
  covered = false,
  revealed = false,
}: {
  panelRef: PanelRef
  /** Under another screen. */
  covered?: boolean
  /** It comes up from under one that closes: there at once. */
  revealed?: boolean
}) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const reduced = useReducedMotion()
  const snack = useSnackbar()
  const { info } = usePanelInfo(panelRef)
  const [isPresent, safeToRemove] = usePresence()
  const leaving = !isPresent
  const frame = useRef<HTMLDivElement>(null)
  const { kind } = usePanelHead(info)
  const cvUrl = info?.kind === 'cv' ? info.cvUrl : null
  // The screen ends at the on-screen keyboard, so a composer at its foot stays in sight (#101).
  const keyboard = useKeyboardInset()
  const quiz = useRunningQuiz() !== null && !covered
  const foot = keyboard + (quiz ? QUIZ_BAR : 0)
  const titleId = panelTitleId(panelRef)
  const viewport = useViewport()
  // The row it opens from, then the one it goes back into; null while it is the whole screen.
  const [row, setRow] = useState<Source | null>(() =>
    reduced ? null : (ws.takeOrigin(panelRef)?.source ?? null),
  )
  const [heading, setHeading] = useState<Heading | null>(null)
  const { progress, fly } = useFlight(row ? 0 : 1)
  // Without a row, and under reduced motion, it fades.
  const [fades, setFades] = useState(row === null)
  const opacity = useMotionValue(fades && !revealed ? 0 : 1)
  const latest = useRef({ ws, row, titleId, safeToRemove })
  useLayoutEffect(() => {
    latest.current = { ws, row, titleId, safeToRemove }
  })
  useLayoutEffect(() => {
    const page = frame.current?.ownerDocument
    if (!page) return
    const { ws, row, titleId, safeToRemove } = latest.current
    const own = page.getElementById(titleId)
    if (!leaving) {
      if (!row) return
      setHeading(row.title && headingOf(own))
      fly(1, () => {
        setRow(null)
        setHeading(null)
      })
      return
    }
    // Still open, two screens down: out of sight already.
    if (placeOf(ws.layout, panelRef)) {
      safeToRemove?.()
      return
    }
    const exit = reduced ? null : ws.exitTo(panelRef)
    if (exit?.to !== 'row') {
      setFades(true)
      return
    }
    setRow(exit.source)
    setHeading(exit.source.title && headingOf(own))
    fly(0, () => safeToRemove?.())
  }, [leaving, reduced, panelRef, fly])
  // The heading takes focus on opening. Until the view (its code, or its name) has come, the screen
  // itself holds it: under it, the row that had it is inert.
  useEffect(() => {
    const screen = frame.current
    if (!screen || covered || document.getElementById(titleId)) return
    screen.focus({ preventScroll: true })
    const waiting = new MutationObserver(() => {
      const own = document.getElementById(titleId)
      if (!own) return
      waiting.disconnect()
      if (document.activeElement === screen) own.focus({ preventScroll: true })
    })
    waiting.observe(screen, { childList: true, subtree: true })
    return () => waiting.disconnect()
  }, [covered, titleId])
  // While its copy travels, the heading is transparent, not hidden: it can take focus.
  useLayoutEffect(() => {
    if (!heading) return
    const own = document.getElementById(titleId)
    if (!own) return
    own.style.opacity = '0'
    return () => {
      own.style.opacity = ''
    }
  }, [heading, titleId])
  useGlide(
    opacity,
    leaving ? 0 : 1,
    {
      ...(leaving ? springs.effectsFast : springs.effectsDefault),
      onComplete: () => (leaving ? safeToRemove?.() : undefined),
    },
    fades,
  )
  /** The screen cut down to its row. */
  const clipPath = useTransform(progress, (p) => {
    if (!row) return 'none'
    const { x, y, w, h } = row.box
    const [t, r, b, l] = [y, viewport.w - x - w, viewport.h - y - h, x].map((v) => mix(v, 0, p))
    return `inset(${t}px ${r}px ${b}px ${l}px round ${cornersBetween(row.radius, '0px 0px 0px 0px', p)})`
  })
  const backgroundColor = useTransform(progress, (p) =>
    row ? colorBetween(row.color, 'var(--color-surface)', p) : 'var(--color-surface)',
  )
  const shown = useTransform(progress, (p) => (row ? shownAt(p) : 1))
  const copyShown = useTransform(progress, copyShownAt)
  // What is around the heading comes up with it, and goes down with it.
  const from = row && heading && rowTitle(row, heading)
  const around = useTransform(progress, (p) =>
    from && heading ? mix(from.y - heading.mark.y, 0, p) : 0,
  )
  return (
    <m.div
      ref={frame}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      inert={covered}
      // Named by the kind in the app bar and the view's own heading; the kind alone while the
      // view is still loading (the heading isn't there yet).
      aria-labelledby={`${titleId}-kind ${titleId}`}
      data-activity-frame=""
      className={`fixed inset-0 overflow-y-auto overscroll-contain bg-surface outline-none ${
        leaving ? 'z-31' : 'z-30'
      }`}
      style={{ clipPath, backgroundColor, opacity, ...(foot ? { bottom: foot } : {}) }}
    >
      {row && (
        <SourceCopy
          source={row}
          opacity={copyShown}
          titled={!from}
          className="fixed z-10"
          at={{ left: row.box.x, top: row.box.y }}
        />
      )}
      {from && heading && (
        <TitleFlight from={from} heading={heading} progress={progress} home={leaving} />
      )}
      <m.div style={{ y: around, opacity: shown }}>
        <div className="cp-appbar">
          <IconButton
            icon="arrowBack"
            label={t('common.back')}
            className="ml-1"
            onClick={() => ws.close(panelRef)}
          />
          <span id={`${titleId}-kind`} className="min-w-0 flex-1 truncate px-2 text-title-m">
            {kind !== info?.title &&
              (kind || <span className="sr-only">{t('activity.loading')}</span>)}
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
                        onSelect: () => openOutside(cvUrl),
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
      {quiz && <RunningQuizChip as="bar" bottom={keyboard} />}
    </m.div>
  )
}

/**
 * F6 and Shift+F6 cycle the page, what is open beside its list (Deadlines, Messages), the panels (left
 * to right, then floating ones back to front) and the shelf (`courses-ux/03` §3.6). Each on its title.
 */
function useCycleKeys() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'F6') return
      const stops = [
        document.getElementById('main'),
        document.getElementById(PANE_TITLE)?.closest<HTMLElement>('[data-activity-frame]') ?? null,
        ...document.querySelectorAll<HTMLElement>('[data-panel]'),
        document.querySelector<HTMLElement>('[data-shelf]'),
      ].filter((element): element is HTMLElement => element !== null && !element.inert)
      if (stops.length < 2) return
      event.preventDefault()
      const active = document.activeElement
      // The last one that has the focus: the pane is a part of the page.
      const at = stops.findLastIndex((stop) => active && stop.contains(active))
      const next = stops[(at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]
      const ref = next.getAttribute('data-panel')
      const target =
        ref !== null
          ? document.getElementById(panelTitleId(ref as PanelRef))
          : next.hasAttribute('data-shelf')
            ? next.querySelector<HTMLElement>('button')
            : next.id === 'main'
              ? (pageTitle() ?? next)
              : document.getElementById(PANE_TITLE)
      target?.focus({ preventScroll: true })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
