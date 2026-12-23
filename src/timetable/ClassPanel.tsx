import { m, useMotionValue, useTransform } from 'motion/react'
import { startTransition, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '../components/IconButton'
import { Modal } from '../components/Modal'
import { useModalDialog } from '../components/useModalDialog'
import { useReducedMotion, useWindowClass } from '../design/media'
import { springs } from '../design/motion'
import { boxBetween, copyShownAt, mix, shownAt } from '../workspace/flight'
import type { Box } from '../workspace/layout'
import { useFlight, useGlide } from '../workspace/useFlight'
import { useViewport } from '../workspace/viewport'
import type { Semester } from './api'
import { CellHeaderText, CellText } from './Cell'
import { cellKind, cellVars } from './cells'
import { useClassParam } from './classParam'
import { ClassDetail } from './ClassDetail'
import { phaseOf, shortOf, type Cls, type Now, type SubjectLook } from './model'

/**
 * Where the open class is shown. The phone: a bottom sheet. Wide windows: a calendar cell grows
 * into the side panel (`CellPanel`); from a list, the side panel slides in.
 */
export function ClassPanelHost({
  classes,
  looks,
  semester,
  now,
  lifted,
  onLanded,
}: {
  classes: Cls[]
  looks: Map<string, SubjectLook>
  semester: Semester | null | undefined
  now: Now
  /** The cell the panel was opened from, if it should fly. */
  lifted: string | null
  /** The cell is back in its place (or the panel closed without a flight). */
  onLanded: () => void
}) {
  const { t } = useTranslation()
  const { compact } = useWindowClass()
  const [key, , closeParam] = useClassParam()
  const c = key ? (classes.find((x) => x.key === key) ?? null) : null
  // The last class shown, kept while its panel closes (the address has already moved on).
  const [shown, setShown] = useState<Cls | null>(c)
  if (c && c.key !== shown?.key) setShown(c)
  // Scrim, Escape and the close button can all fire at once: close only once.
  const closing = useRef<string | null>(null)
  const close = () => {
    if (!key || closing.current === key) return
    closing.current = key
    closeParam()
  }
  useEffect(() => {
    if (key) closing.current = null
  }, [key])

  const body = c ?? shown
  if (!compact && body && lifted === body.key) {
    return (
      <CellPanel
        key={body.key}
        c={body}
        look={looks.get(shortOf(body.o))}
        semester={semester}
        now={now}
        open={c !== null}
        onClose={close}
        onDone={onLanded}
      />
    )
  }
  return (
    <Modal
      open={c !== null}
      onClose={close}
      variant="side"
      title={body ? body.o.subject : t('timetable.detail.title')}
      titleHidden
    >
      {body && (
        <ClassDetail c={body} now={now} look={looks.get(shortOf(body.o))} semester={semester} />
      )}
    </Modal>
  )
}

/** The class's cell in the calendar, if it is drawn now. */
function cellBox(key: string): Box | null {
  const rect = document.querySelector(`[data-cell="${key}"]`)?.getBoundingClientRect()
  if (!rect || rect.width === 0) return null
  return { x: rect.left, y: rect.top, w: rect.width, h: rect.height }
}

const CELL_PADDING = '6px 8px 6px 10px'
const HEADER_PADDING = '16px 18px 16px 22px'
/** The corners of the cell, of the header, of the panel. */
const CORNERS = { cell: 12, head: 20, panel: 28 }

/**
 * A calendar cell opening into the class panel (wide windows), on the native `<dialog>`. One object
 * moves (#207), read from one number (`useFlight`): the cell's box grows into the panel's, and the
 * coloured cell on it becomes the panel's header, its small text giving way to the header's. What
 * is under the header is laid out at its final size from the start, so nothing moves inside the
 * box as it opens. Closing runs it back into the cell, wherever that is now; with the cell gone
 * (another week), it leaves to the right. Reduced motion: it fades.
 */
function CellPanel({
  c,
  look,
  semester,
  now,
  open,
  onClose,
  onDone,
}: {
  c: Cls
  look: SubjectLook | undefined
  semester: Semester | null | undefined
  now: Now
  /** False starts the flight back; `onDone` runs when it lands. */
  open: boolean
  onClose: () => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  const reduced = useReducedMotion()
  const viewport = useViewport()
  const panel = useRef<HTMLDivElement>(null)
  const slot = useRef<HTMLDivElement>(null)
  const subject = useRef<HTMLHeadingElement>(null)
  const { close, dialogProps } = useModalDialog({ onClose, focusTarget: () => subject.current })
  const width = Math.min(440, viewport.w - 32)
  const full: Box = { x: viewport.w - 16 - width, y: 16, w: width, h: viewport.h - 32 }

  /** The cell, while the panel is on its way from it or to it; null once it is in its place. */
  const [cell, setCell] = useState<Box | null>(() => (reduced ? null : cellBox(c.key)))
  /** The header's place in the panel. */
  const [head, setHead] = useState<Box | null>(null)
  const { progress, fly } = useFlight(cell ? 0 : 1)
  // The frame first, its details just after, built between the flight's frames (as panels do, #191).
  const [content, setContent] = useState(false)
  useEffect(() => startTransition(() => setContent(true)), [])

  const latest = useRef({ key: c.key, onDone, cell })
  useLayoutEffect(() => {
    latest.current = { key: c.key, onDone, cell }
  })
  useLayoutEffect(() => {
    const at = slot.current
    if (!at || reduced) return
    const { key, onDone, cell } = latest.current
    setHead({ x: at.offsetLeft, y: at.offsetTop, w: at.offsetWidth, h: at.offsetHeight })
    if (open) {
      if (cell) fly(1, () => setCell(null))
      return
    }
    setCell(cellBox(key))
    fly(0, onDone)
  }, [open, reduced, fly])

  const opacity = useMotionValue(reduced ? 0 : 1)
  useGlide(
    opacity,
    open ? 1 : 0,
    { duration: 0.15, onComplete: () => (open ? undefined : onDone()) },
    reduced,
  )

  /** Out past the edge, when there is no cell to go back to. */
  const away = cell ?? { ...full, x: viewport.w + 16 }
  const box = (p: number) => boxBetween(away, full, p)
  const left = useTransform(progress, (p) => box(p).x)
  const top = useTransform(progress, (p) => box(p).y)
  const boxWidth = useTransform(progress, (p) => box(p).w)
  const boxHeight = useTransform(progress, (p) => box(p).h)
  const borderRadius = useTransform(progress, (p) =>
    cell ? mix(CORNERS.cell, CORNERS.panel, p) : CORNERS.panel,
  )
  const shown = useTransform(progress, (p) => (cell ? shownAt(p) : 1))
  const cellShown = useTransform(progress, copyShownAt)
  // The coloured cell on the box: all of it at the cell, the header's place in the panel.
  const block = (p: number) =>
    cell && head ? boxBetween({ ...cell, x: 0, y: 0 }, head, p) : { x: 0, y: 0, w: 0, h: 0 }
  const blockLeft = useTransform(progress, (p) => block(p).x)
  const blockTop = useTransform(progress, (p) => block(p).y)
  const blockWidth = useTransform(progress, (p) => block(p).w)
  const blockHeight = useTransform(progress, (p) => block(p).h)
  const blockRadius = useTransform(progress, (p) => mix(CORNERS.cell, CORNERS.head, p))
  const vars = cellVars(look?.tone ?? 4, phaseOf(c, now) === 'past')

  return (
    <dialog {...dialogProps} aria-label={c.o.subject}>
      <m.div
        aria-hidden="true"
        className="cp-scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: open ? 0.45 : 0 }}
        transition={springs.effectsDefault}
        onClick={close}
      />
      <m.div
        ref={panel}
        className="fixed overflow-hidden bg-surface-container-low"
        style={{ left, top, width: boxWidth, height: boxHeight, borderRadius, opacity }}
      >
        {/* The header is out of sight while the cell flies there, so the focus goes to its words. */}
        <h2 ref={subject} tabIndex={-1} className="sr-only">
          {c.o.subject}
        </h2>
        {/* The size it will have, not the box's as it moves. */}
        <div className="relative flex flex-col" style={{ width: full.w, height: full.h }}>
          <m.div className="flex items-center gap-2 pt-3 pr-3 pb-2 pl-6" style={{ opacity: shown }}>
            <span className="flex-1 text-title-l">{t('timetable.detail.title')}</span>
            <IconButton icon="close" label={t('common.close')} onClick={close} />
          </m.div>
          {/* The header: the cell, grown up; hidden while the moving one stands in for it. */}
          <div
            ref={slot}
            data-kind={cellKind(c)}
            className="cp-cell mx-4 flex flex-none flex-col"
            style={{
              ...vars,
              position: 'relative',
              inset: 'auto',
              borderRadius: CORNERS.head,
              padding: HEADER_PADDING,
              visibility: cell ? 'hidden' : 'visible',
            }}
          >
            <CellHeaderText c={c} />
          </div>
          <m.div
            className="min-h-0 flex-1 overflow-y-auto px-6 pt-4 pb-6"
            style={{ opacity: shown }}
          >
            {content && <ClassDetail c={c} now={now} look={look} semester={semester} headless />}
          </m.div>
        </div>

        {cell && head && (
          <m.div
            aria-hidden="true"
            data-kind={cellKind(c)}
            className="cp-cell"
            style={{
              ...vars,
              inset: 'auto',
              left: blockLeft,
              top: blockTop,
              width: blockWidth,
              height: blockHeight,
              borderRadius: blockRadius,
            }}
          >
            {/* The cell's own text, travelling with it, giving way to the header's. */}
            <m.span
              className="absolute inset-0 flex flex-col"
              style={{ padding: CELL_PADDING, opacity: cellShown }}
            >
              <CellText c={c} compact={false} height={cell.h} />
            </m.span>
            <m.span
              className="absolute top-0 left-0 flex flex-col"
              style={{ width: head.w, padding: HEADER_PADDING, opacity: shown }}
            >
              <CellHeaderText c={c} />
            </m.span>
          </m.div>
        )}
      </m.div>
    </dialog>
  )
}
