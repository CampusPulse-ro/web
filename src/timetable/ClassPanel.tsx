import { m } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '../components/IconButton'
import { Modal } from '../components/Modal'
import { useModalDialog } from '../components/useModalDialog'
import { useReducedMotion, useWindowClass } from '../design/media'
import { springs } from '../design/motion'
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

interface Box {
  left: number
  top: number
  width: number
  height: number
}

function boxOf(element: Element | null | undefined): Box | null {
  if (!element) return null
  const rect = element.getBoundingClientRect()
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
}
const cellBox = (key: string) => boxOf(document.querySelector(`[data-cell="${key}"]`))

const CELL_PADDING = '6px 8px 6px 10px'
const HEADER_PADDING = '16px 18px 16px 22px'

/**
 * A calendar cell opening into the class panel (wide windows), prototype D's flight on the native
 * `<dialog>`. One moving element carries the cell's fill, edge and text from its place in the grid
 * to the panel's header, the cell's small text crossfading into the header's larger text as it
 * grows; the panel opens downwards from the header, and the rest fades in once the header has
 * landed. Closing flies back while the panel folds up and fades, and the cell reappears in the
 * frame the flight lands. Reduced
 * motion: no flight, the panel just appears.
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
  const panel = useRef<HTMLDivElement>(null)
  const slot = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'opening' | 'open' | 'closing' | 'gone'>(
    reduced ? 'open' : 'opening',
  )
  const [cell, setCell] = useState<Box | null>(() => cellBox(c.key))
  const [head, setHead] = useState<Box | null>(null)
  const [frame, setFrame] = useState<Box | null>(null)
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  })
  const { close, dialogProps } = useModalDialog({ onClose, focusTarget: () => panel.current })

  useLayoutEffect(() => {
    setHead(boxOf(slot.current))
    setFrame(boxOf(panel.current))
  }, [])

  // Closing: fly back to wherever the cell is now, or just finish if it has gone.
  const [wasOpen, setWasOpen] = useState(open)
  if (wasOpen !== open) {
    setWasOpen(open)
    if (!open) {
      const to = cellBox(c.key)
      if (to && head && !reduced) {
        setCell(to)
        setPhase('closing')
      } else setPhase('gone')
    }
  }
  useEffect(() => {
    if (phase === 'gone') done.current()
  }, [phase])

  const vars = cellVars(look?.tone ?? 4, phaseOf(c, now) === 'past')
  const leaving = phase === 'closing' || phase === 'gone'
  const flying = (phase === 'opening' || phase === 'closing') && cell && head
  const headClip =
    head && frame
      ? `inset(${head.top - frame.top}px ${frame.left + frame.width - head.left - head.width}px ${
          frame.top + frame.height - head.top - head.height
        }px ${head.left - frame.left}px round 20px)`
      : 'inset(0px 0px 100% 0px round 20px)'
  const full = 'inset(0px 0px 0px 0px round 28px)'

  return (
    <dialog {...dialogProps} aria-label={c.o.subject}>
      <m.div
        aria-hidden="true"
        className="cp-scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: leaving ? 0 : 0.45 }}
        transition={springs.effectsDefault}
        onClick={close}
      />
      <div
        ref={panel}
        tabIndex={-1}
        className="fixed top-4 right-4 bottom-4 flex flex-col outline-none"
        style={{ width: 'min(440px, calc(100vw - 32px))' }}
      >
        {head && frame && (
          <m.div
            className="absolute inset-0 rounded-xl bg-surface-container-low"
            initial={{ clipPath: reduced ? full : headClip, opacity: 1 }}
            // Closing: the surface folds up and fades at once while the cell flies home, so no
            // dark rectangle is left at the top right waiting for the flight to land.
            animate={leaving ? { clipPath: headClip, opacity: 0 } : { clipPath: full, opacity: 1 }}
            transition={
              leaving
                ? { clipPath: springs.spatialDefault, opacity: springs.effectsFast }
                : springs.spatialDefault
            }
          />
        )}
        <div className="relative flex min-h-0 flex-1 flex-col">
          <m.div
            className="flex items-center gap-2 pt-3 pr-3 pb-2 pl-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: phase === 'open' ? 1 : 0 }}
            transition={springs.effectsDefault}
          >
            <span className="flex-1 text-title-l">{t('timetable.detail.title')}</span>
            <IconButton icon="close" label={t('common.close')} onClick={close} />
          </m.div>
          {/* the header: the cell, grown up; hidden while the flying copy is in the air */}
          <div
            ref={slot}
            data-kind={cellKind(c)}
            className="cp-cell mx-4 flex flex-col"
            style={{
              ...vars,
              position: 'relative',
              inset: 'auto',
              borderRadius: 20,
              padding: HEADER_PADDING,
              visibility: phase === 'open' ? 'visible' : 'hidden',
            }}
          >
            <CellHeaderText c={c} />
          </div>
          <m.div
            className="min-h-0 flex-1 overflow-y-auto px-6 pt-4 pb-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: phase === 'open' ? 1 : 0 }}
            transition={phase === 'open' ? springs.effectsDefault : { duration: 0.08 }}
          >
            <ClassDetail c={c} now={now} look={look} semester={semester} headless />
          </m.div>
        </div>
      </div>

      {flying && (
        <m.div
          aria-hidden="true"
          data-kind={cellKind(c)}
          className="cp-cell z-10"
          style={{ ...vars, position: 'fixed', inset: 'auto' }}
          initial={{ ...(leaving ? head : cell), borderRadius: leaving ? 20 : 12 }}
          animate={{ ...(leaving ? cell : head), borderRadius: leaving ? 12 : 20 }}
          transition={springs.spatialDefault}
          onAnimationComplete={() => (leaving ? done.current() : setPhase('open'))}
        >
          {/* the cell's own text, travelling with it, crossfading with the header's */}
          <m.span
            className="absolute inset-0 flex flex-col"
            style={{ padding: CELL_PADDING }}
            initial={{ opacity: leaving ? 0 : 1 }}
            animate={{ opacity: leaving ? 1 : 0 }}
            transition={leaving ? { duration: 0.2, delay: 0.14 } : { duration: 0.14 }}
          >
            <CellText c={c} compact={false} height={cell.height} />
          </m.span>
          <m.span
            className="absolute top-0 left-0 flex flex-col"
            style={{ width: head.width, padding: HEADER_PADDING }}
            initial={{ opacity: leaving ? 1 : 0 }}
            animate={{ opacity: leaving ? 0 : 1 }}
            transition={leaving ? { duration: 0.12 } : { duration: 0.2, delay: 0.12 }}
          >
            <CellHeaderText c={c} />
          </m.span>
        </m.div>
      )}
    </dialog>
  )
}
