import { AnimatePresence, m, useDragControls, type PanInfo } from 'motion/react'
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useReducedMotion, useWindowClass } from '../design/media'
import { springs } from '../design/motion'
import { Icon, type IconName } from './Icon'
import { IconButton } from './IconButton'

/**
 * - `dialog`: an M3 basic dialog, centred, at every width (short confirmations).
 * - `sheet`: a bottom sheet on the phone, a basic dialog on wider screens (forms).
 * - `side`: a bottom sheet on the phone, a side sheet on wider screens (a task beside a list).
 */
export type ModalVariant = 'dialog' | 'sheet' | 'side'

/** What the surface is right now: the variant at this window size. */
type Surface = 'dialog' | 'bottom' | 'side'

const SurfaceContext = createContext<Surface>('dialog')

export interface ModalProps {
  open: boolean
  /** Escape, the scrim, the handle or a Cancel button: the parent sets `open` to false. */
  onClose: () => void
  title: ReactNode
  /** A line under the title. */
  description?: ReactNode
  /** An icon above a dialog's title (M3: what the dialog is about, e.g. delete). */
  icon?: IconName
  iconTone?: 'primary' | 'error'
  variant?: ModalVariant
  /** Blocks closing (Escape, the scrim, dragging) while something is being saved. */
  busy?: boolean
  children?: ReactNode
}

/**
 * A modal surface on the native `<dialog>`: the browser traps focus, makes the page inert and
 * closes it on Escape. It opens on a spring and leaves on a calmer one; under reduced motion it
 * only fades. Focus goes to the element marked `data-autofocus` (else the first field, else the
 * surface itself, so the title is read), and comes back to where it was after closing.
 *
 * The bottom sheet is M3's modal bottom sheet: no close button, a drag handle (also a button that
 * closes it), it follows the finger and flings closed; while its content fits, a drag anywhere
 * on it (not on a control) moves it too.
 */
export function Modal(props: ModalProps) {
  return <AnimatePresence>{props.open && <ModalSurface key="modal" {...props} />}</AnimatePresence>
}

function ModalSurface({
  onClose,
  title,
  description,
  icon,
  iconTone = 'primary',
  variant = 'sheet',
  busy = false,
  children,
}: ModalProps) {
  const { t } = useTranslation()
  const { compact } = useWindowClass()
  const reduced = useReducedMotion()
  const surface: Surface =
    variant === 'dialog' ? 'dialog' : compact ? 'bottom' : variant === 'side' ? 'side' : 'dialog'
  const ref = useRef<HTMLDialogElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const drag = useDragControls()
  const titleId = useId()
  const descriptionId = useId()
  // The latest props, for the native events and the cleanup below.
  const latest = useRef({ onClose, busy })
  useEffect(() => {
    latest.current = { onClose, busy }
  })
  // Set while this surface closes its own dialog (after the exit animation).
  const leaving = useRef(false)

  const close = () => {
    if (!latest.current.busy) latest.current.onClose()
  }

  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (!dialog.open) dialog.showModal()
    const body = bodyRef.current
    const first =
      body?.querySelector<HTMLElement>('[data-autofocus]') ??
      body?.querySelector<HTMLElement>('input:not([type=hidden]), textarea, select') ??
      panelRef.current
    first?.focus({ preventScroll: true })
    return () => {
      leaving.current = true
      if (dialog.open) dialog.close()
      // The browser gives focus back on close, but not when the focused control was removed
      // first (the content changes as a flow moves on), so this does it then.
      const active = document.activeElement
      if (opener?.isConnected && (!active || active === document.body || !active.isConnected)) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [])

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 120 || info.velocity.y > 700) close()
  }

  const motionProps = reduced
    ? {
        initial: { opacity: 0, ...(surface === 'dialog' ? { x: '-50%', y: '-50%' } : {}) },
        animate: { opacity: 1, transition: springs.effectsDefault },
        exit: { opacity: 0, transition: springs.effectsFast },
      }
    : surface === 'bottom'
      ? {
          initial: { y: '100%' },
          animate: { y: 0, transition: springs.spatialDefault },
          exit: { y: '100%', transition: springs.effectsDefault },
        }
      : surface === 'side'
        ? {
            initial: { x: '110%' },
            animate: { x: 0, transition: springs.spatialDefault },
            exit: { x: '110%', transition: springs.effectsDefault },
          }
        : {
            initial: { opacity: 0, scale: 0.9, x: '-50%', y: '-50%' },
            animate: {
              opacity: 1,
              scale: 1,
              x: '-50%',
              y: '-50%',
              transition: springs.spatialFast,
            },
            exit: {
              opacity: 0,
              scale: 0.95,
              x: '-50%',
              y: '-50%',
              transition: springs.effectsFast,
            },
          }

  const heading = (size: 'headline' | 'title') => (
    <h2
      id={titleId}
      className={`m-0 ${size === 'headline' ? 'text-headline-s' : 'text-title-l'} text-on-surface ${
        icon && surface === 'dialog' ? 'text-center' : ''
      }`}
    >
      {title}
    </h2>
  )
  const describe = description && (
    <p id={descriptionId} className="m-0 text-body-m text-on-surface-variant">
      {description}
    </p>
  )

  return (
    <dialog
      ref={ref}
      className="cp-dialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault() // the parent closes it, so `open` stays the truth
        close()
      }}
      onClose={() => {
        // The browser closed it on its own (a second Escape while busy can't be stopped):
        // tell the parent, so `open` and the dialog agree again.
        if (!leaving.current) latest.current.onClose()
      }}
    >
      <m.div
        className="cp-scrim"
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.4 }}
        exit={{ opacity: 0 }}
        transition={springs.effectsDefault}
        onClick={close}
      />
      <SurfaceContext.Provider value={surface}>
        <m.div
          ref={panelRef}
          tabIndex={-1}
          className={`outline-none ${
            surface === 'bottom'
              ? 'cp-sheet'
              : surface === 'side'
                ? 'cp-side-sheet'
                : `cp-basic-dialog ${variant === 'sheet' ? 'cp-basic-dialog--wide' : ''}`
          }`}
          {...motionProps}
          {...(surface === 'bottom'
            ? {
                drag: 'y' as const,
                dragControls: drag,
                dragListener: false,
                dragConstraints: { top: 0, bottom: 0 },
                dragElastic: { top: 0.04, bottom: busy ? 0.1 : 0.8 },
                onDragEnd,
              }
            : {})}
        >
          {surface === 'bottom' && (
            <>
              <div
                className="cp-sheet-handle"
                onPointerDown={(event) => {
                  // no text selection while the sheet is dragged by mouse
                  event.preventDefault()
                  drag.start(event)
                }}
              >
                <button type="button" aria-label={t('common.close')} onClick={close}>
                  <span />
                </button>
              </div>
              <SheetBody bodyRef={bodyRef} onDragStart={(event) => drag.start(event)}>
                <div className="flex flex-col gap-2 pb-5">
                  {heading('headline')}
                  {describe}
                </div>
                {children}
              </SheetBody>
            </>
          )}
          {surface === 'side' && (
            <>
              <div className="flex flex-none items-center gap-2 pt-3 pr-3 pb-1 pl-6">
                <div className="min-w-0 flex-1">{heading('title')}</div>
                <IconButton
                  icon="close"
                  label={t('common.close')}
                  onClick={close}
                  disabled={busy}
                />
              </div>
              <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-6 pt-2 pb-6">
                {describe && <div className="pb-5">{describe}</div>}
                {children}
              </div>
            </>
          )}
          {surface === 'dialog' && (
            <div ref={bodyRef} className="min-h-0 overflow-y-auto p-6">
              <div className={`flex flex-col gap-4 pb-6 ${icon ? 'items-center' : ''}`}>
                {icon && (
                  <Icon
                    name={icon}
                    className={iconTone === 'error' ? 'text-error' : 'text-primary'}
                  />
                )}
                {heading('headline')}
                {describe && <div className={icon ? 'self-stretch' : ''}>{describe}</div>}
              </div>
              {children}
            </div>
          )}
        </m.div>
      </SurfaceContext.Provider>
    </dialog>
  )
}

/** Controls never start a drag of the sheet. */
const noDrag = 'input, textarea, select, button, a, label, [role=radio], [role=switch]'

/**
 * The bottom sheet's scroll area. While its content fits, a touch drag on it (not on a control)
 * moves the sheet; once it scrolls, only the handle does, so scrolling still works.
 */
function SheetBody({
  bodyRef,
  onDragStart,
  children,
}: {
  bodyRef: RefObject<HTMLDivElement | null>
  onDragStart: (event: ReactPointerEvent) => void
  children: ReactNode
}) {
  const [scrolls, setScrolls] = useState(false)
  useLayoutEffect(() => {
    const body = bodyRef.current
    if (!body) return
    const check = () => setScrolls(body.scrollHeight > body.clientHeight + 1)
    const observer = new ResizeObserver(check)
    observer.observe(body)
    check()
    return () => observer.disconnect()
  }, [bodyRef])
  return (
    <div
      ref={bodyRef}
      className="cp-sheet-body"
      style={{ touchAction: scrolls ? 'pan-y' : 'none' }}
      onPointerDown={(event) => {
        if (scrolls || event.pointerType === 'mouse') return
        if (event.target instanceof Element && event.target.closest(noDrag)) return
        onDragStart(event)
      }}
    >
      {children}
    </div>
  )
}

/**
 * A modal's buttons. In a dialog or side sheet they sit at the end of a row (the main action
 * last); in a bottom sheet they stack full width, the main action on top, where a thumb reaches.
 */
export function ModalActions({ children }: { children: ReactNode }) {
  const surface = useContext(SurfaceContext)
  return (
    <div
      className={
        surface === 'bottom'
          ? 'flex flex-col-reverse gap-2 pt-6 *:w-full'
          : 'flex flex-wrap items-center justify-end gap-2 pt-6'
      }
    >
      {children}
    </div>
  )
}
