import { AnimatePresence, m } from 'motion/react'
import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { CvAssignment } from '../../api/useCampusVirtualActivities'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { IconButton } from '../../components/IconButton'
import { LoadingIndicator } from '../../components/Shape'
import { VisuallyHidden } from '../../components/VisuallyHidden'
import { springs } from '../../design/motion'
import { useBytes } from '../../i18n/bytes'
import { inTab } from '../../files/inTab'
import { saveBlob } from '../../files/links'
import { fileProblems } from './checks'
import { FILE_ICON, kindOfFile } from './files'
import { rowOffer, type Offer } from './offers'
import type { ConversionStatus } from '../../files/preview'
import { staging, type Stage, type StagedFile } from './staging'
import { useProblemText } from './text'
import { openOwnFile } from '../../addresses'

/** Opens a staged file in a new tab, so the student sees what is about to go; one that a tab can't
 * show is saved, to be opened from there. */
function preview(file: File) {
  const shown = inTab(file)
  if (!shown) return saveBlob(file, file.name)
  const url = URL.createObjectURL(shown)
  openOwnFile(url)
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Enough of them to know what is meant. */
const someOf = (symbols: string[] = []) =>
  symbols.slice(0, 20).join(' ') + (symbols.length > 20 ? ' …' : '')

/**
 * The staging list (spec 05 §5.3): each file with its type, size and state (Ready, a problem with
 * its offer, converting, "From notes.txt" with Undo), Remove, and a handle to reorder when the
 * order matters (pointer or ↑/↓ on the handle). Rows come and go on height and opacity.
 */
export function StagedList({
  cmid,
  stage,
  rules,
  reorder,
  onOffer,
  announce,
  disabled,
  kept = [],
  serverWait = null,
}: {
  cmid: number
  stage: Stage
  rules: CvAssignment
  reorder: boolean
  /** `withoutSymbols`: the student accepts that the PDF loses what its font can't draw. */
  onOffer: (offer: Offer, withoutSymbols?: boolean) => void
  announce: (text: string) => void
  disabled: boolean
  /** The handed-in files that stay (a new file with one's name is a duplicate). */
  kept?: { name: string }[]
  /** CampusPulse's converter on the row converting: queued (with its place) or converting. */
  serverWait?: ConversionStatus | null
}) {
  const { t } = useTranslation()
  const bytes = useBytes()
  const problemText = useProblemText()
  const list = useRef<HTMLUListElement>(null)
  const names = [...kept, ...stage.files.map((item) => ({ name: item.file.name }))]

  const moveBy = (item: StagedFile, delta: -1 | 1) => {
    const at = stage.files.indexOf(item)
    const to = at + delta
    if (to < 0 || to >= stage.files.length) return
    staging.move(cmid, item.id, delta)
    announce(
      t('assign.moved', { name: item.file.name, position: to + 1, total: stage.files.length }),
    )
  }

  /** Dragging a handle: the row moves past a neighbour once the pointer passes its middle. */
  const dragFrom = (item: StagedFile) => (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    const onMove = (move: globalThis.PointerEvent) => {
      const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-staged]') ?? [])]
      const at = rows.findIndex((row) => row.dataset.staged === item.id)
      const above = rows[at - 1]?.getBoundingClientRect()
      const below = rows[at + 1]?.getBoundingClientRect()
      if (above && move.clientY < above.top + above.height / 2) staging.move(cmid, item.id, -1)
      else if (below && move.clientY > below.top + below.height / 2) staging.move(cmid, item.id, 1)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <ul
      ref={list}
      className="m-0 flex list-none flex-col gap-1 p-0"
      aria-label={t('assign.staged', { count: stage.files.length })}
    >
      <AnimatePresence initial={false}>
        {stage.files.map((item, index) => {
          const problems = fileProblems(
            { name: item.file.name, size: item.file.size },
            names,
            rules,
          )
          const offer = rowOffer(item, rules, problems)
          const converting = stage.converting.includes(item.id)
          const failed = stage.failed?.ids.includes(item.id) ? stage.failed.reason : null
          const problemId = `staged-${item.id}-state`
          return (
            <m.li
              key={item.id}
              layout="position"
              data-staged={item.id}
              className="overflow-hidden rounded-md bg-surface-container-high"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{
                height: springs.spatialFast,
                opacity: springs.effectsFast,
                layout: springs.spatialFast,
              }}
            >
              <div className="flex items-center gap-2 py-1.5 pr-1 pl-2">
                {reorder && (
                  <button
                    type="button"
                    className="cp-state grid size-8 flex-none cursor-grab touch-none place-items-center rounded-full text-on-surface-variant"
                    aria-label={t('assign.moveHandle', {
                      name: item.file.name,
                      position: index + 1,
                      total: stage.files.length,
                    })}
                    onPointerDown={dragFrom(item)}
                    onKeyDown={(event: KeyboardEvent) => {
                      if (event.key === 'ArrowUp') {
                        event.preventDefault()
                        moveBy(item, -1)
                      } else if (event.key === 'ArrowDown') {
                        event.preventDefault()
                        moveBy(item, 1)
                      }
                    }}
                  >
                    <Icon name="dragIndicator" size={20} />
                  </button>
                )}
                <span className="grid size-8 flex-none place-items-center text-on-surface-variant">
                  {converting ? (
                    <LoadingIndicator contained={false} size={22} />
                  ) : (
                    <Icon name={FILE_ICON[kindOfFile(item.file.name)]} size={20} />
                  )}
                </span>
                <button
                  type="button"
                  className="min-w-0 flex-1 cursor-pointer rounded-sm text-left"
                  aria-describedby={problemId}
                  onClick={() => preview(item.file)}
                >
                  <span className="block truncate text-body-m">{item.file.name}</span>
                  <span className="block text-body-s text-on-surface-variant tabular-nums">
                    {bytes(item.file.size)}
                    {item.from && (
                      <>
                        {', '}
                        {t('assign.from', {
                          name:
                            item.from.length === 1
                              ? item.from[0].file.name
                              : t('assign.fromFiles', { count: item.from.length }),
                        })}
                      </>
                    )}
                  </span>
                </button>
                {problems.length === 0 && !converting && (
                  <span className="flex flex-none items-center gap-1 pr-1 text-label-m text-success">
                    <Icon name="check" size={16} />
                    {t('assign.ready')}
                  </span>
                )}
                {item.from && !converting && (
                  <Button
                    variant="text"
                    size="sm"
                    icon="undo"
                    disabled={disabled}
                    onClick={() => {
                      staging.undo(cmid, item.id)
                      announce(t('assign.undone', { name: item.file.name }))
                    }}
                  >
                    {t('assign.undo')}
                  </Button>
                )}
                <IconButton
                  icon="close"
                  label={t('assign.remove', { name: item.file.name })}
                  disabled={disabled || converting}
                  onClick={() => staging.remove(cmid, item.id)}
                />
              </div>
              <div id={problemId} className="flex flex-col gap-1.5 pr-3 pb-2 pl-12 empty:hidden">
                {converting && (
                  <span className="text-body-s text-on-surface-variant">
                    {serverWait?.state === 'queued' && serverWait.position
                      ? `${t('assign.converting')} ${t('file.queued', { count: serverWait.position })}`
                      : t('assign.converting')}
                  </span>
                )}
                {failed && (
                  <span role="alert" className="flex items-start gap-1.5 text-body-s text-error">
                    <Icon name="error" size={16} className="mt-px" />
                    {failed === 'unreadable'
                      ? t('assign.convertFailed', { name: item.file.name })
                      : failed === 'symbols'
                        ? t('assign.symbolsMissing', { symbols: someOf(stage.failed?.symbols) })
                        : t(`assign.serverFailure.${failed}`, { name: item.file.name })}
                  </span>
                )}
                {failed === 'symbols' && offer && (
                  <Button
                    variant="tonal"
                    size="sm"
                    className="self-start"
                    disabled={disabled}
                    onClick={() => onOffer(offer, true)}
                  >
                    {t('assign.convertWithout')}
                  </Button>
                )}
                {item.from && !converting && (
                  <span className="text-body-s">{t('assign.checkConverted')}</span>
                )}
                {!converting &&
                  problems.map((problem) => (
                    <span
                      key={problem.kind}
                      className="flex items-start gap-1.5 text-body-s text-error"
                    >
                      <Icon name="error" size={16} className="mt-px" />
                      <VisuallyHidden>{`${t('assign.problemLabel')}: `}</VisuallyHidden>
                      {problemText(problem, item.file.size)}
                    </span>
                  ))}
                {offer && !converting && !failed && (
                  <span className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="tonal"
                      size="sm"
                      icon="pictureAsPdf"
                      disabled={disabled}
                      onClick={() => onOffer(offer)}
                    >
                      {t('assign.convertPdf')}
                    </Button>
                    {offer.kind === 'server' && (
                      <span className="text-body-s text-on-surface-variant">
                        {t('assign.serverConvertNote')}
                      </span>
                    )}
                  </span>
                )}
              </div>
            </m.li>
          )
        })}
      </AnimatePresence>
    </ul>
  )
}
