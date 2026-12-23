import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { m, useDragControls } from 'motion/react'
import { useTranslation } from 'react-i18next'
import type { CvQuizGap, CvQuizInput, CvQuizQuestion } from '../../api/useCvQuizzes'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { IconButton } from '../../components/IconButton'
import { MenuButton } from '../../components/Menu'
import { VisuallyHidden } from '../../components/VisuallyHidden'
import { springs } from '../../design/motion'
import { useBytes } from '../../i18n/bytes'
import { HtmlContent } from '../assign/Intro'
import { countWords } from '../assign/checks'
import { hasMoreFormatting, htmlToPlain, type Draft } from './answers'
import { STATE_LOOK } from './looks'
import { RichText } from './RichText'
import { num } from './time'

/** A Campus Virtual fragment the API sanitised (a choice's text, a stem), inline. */
function Html({ html, className }: { html: string; className?: string }) {
  // Sanitised by the API (HtmlSanitizer: no scripts, event handlers, frames or forms).
  return (
    <span className={`cp-html ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: html }} />
  )
}

/** "1 mark", "0.5 marks". */
function useMarks() {
  const { t } = useTranslation()
  return (mark: number | null, max: number | null) =>
    max === null
      ? null
      : mark === null
        ? t('quiz.marks', { count: max, value: num(max) })
        : t('quiz.markOf', { mark: num(mark), max: num(max) })
}

/**
 * One question of an attempt (UX spec 06 §6.6): a fieldset with its number and marks, the flag,
 * the text, the control for its type, and after a Check the state and feedback. Gaps (cloze, gap
 * select, drag words, an inline short answer) get their controls in place, in the text.
 */
export function QuestionFrame({
  question,
  draft,
  aside,
  refused,
  onTakeBack,
  onDropAside,
  onDraft,
  locked,
  still,
  onFlag,
  onCheck,
  onTryAgain,
  onAttach,
  busy,
}: {
  question: CvQuizQuestion
  draft: Draft
  /** This browser had another answer, put aside for a newer one from elsewhere. */
  aside: boolean
  /** Campus Virtual doesn't take the answer as it is. */
  refused: boolean
  onTakeBack: () => void
  onDropAside: () => void
  onDraft: (draft: Draft) => void
  /** Time's up, or the attempt can't take answers: nothing changes. */
  locked: boolean
  /** Its answer is on its way with the whole page: nothing changes meanwhile. */
  still: boolean
  onFlag: (flagged: boolean) => void
  onCheck: () => void
  onTryAgain: () => void
  onAttach: (keep: string[], files: File[]) => void
  busy: boolean
}) {
  const { t } = useTranslation()
  const marks = useMarks()
  const legendId = useId()
  const textId = useId()
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const onElement = useCallback((el: HTMLDivElement | null) => setElement(el), [])
  const input = question.input
  const disabled = locked || still || !input || input.readOnly
  const description = question.type === 'description'
  const look = STATE_LOOK[question.state]
  const checked = question.feedbackHtml !== null || question.rightAnswerHtml !== null
  // Checked with tries left, Moodle hasn't graded it yet: the feedback says it, not a state.
  const graded =
    question.state === 'correct' || question.state === 'partial' || question.state === 'incorrect'
  const showState = !question.canTryAgain || graded

  // After Check, focus goes to Try again (or the feedback); after Try again, back to the answer.
  const frame = useRef<HTMLFieldSetElement>(null)
  const acted = useRef<'check' | 'tryAgain' | null>(null)
  useEffect(() => {
    const done = acted.current
    const root = frame.current
    if (!done || !root || busy) return
    acted.current = null
    const target =
      done === 'check'
        ? (root.querySelector<HTMLElement>('[data-try-again]') ??
          root.querySelector<HTMLElement>('[data-feedback]'))
        : root.querySelector<HTMLElement>(
            'input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled])',
          )
    target?.focus()
  }, [busy, question.canTryAgain, question.canCheck])

  if (question.blockedByPrevious)
    return (
      <section className="rounded-xl bg-surface-container p-4">
        <p className="m-0 text-body-m text-on-surface-variant">{t('quiz.blocked')}</p>
      </section>
    )

  if (description) return <HtmlContent html={question.html} lines={null} className="text-body-l" />

  return (
    <fieldset
      ref={frame}
      className="m-0 flex min-w-0 flex-col gap-3 rounded-xl border-0 bg-surface-container p-4"
      // With its text, which a reader wouldn't hear on the way from one answer box to the next. Not
      // where the boxes stand in the text: each says which blank it is.
      aria-labelledby={
        question.html && input?.kind !== 'gaps' && !input?.inline
          ? `${legendId} ${textId}`
          : legendId
      }
    >
      <div className="flex items-center gap-2">
        <h3 id={legendId} className="m-0 text-title-m">
          {t('quiz.question', { number: question.number })}
        </h3>
        <span className="flex-1 text-label-l text-on-surface-variant">
          {marks(question.mark, question.maxMark)}
        </span>
        <IconButton
          icon="pushPin"
          label={question.flagged ? t('quiz.unflag') : t('quiz.flag')}
          aria-pressed={question.flagged}
          className={question.flagged ? 'text-tertiary' : ''}
          disabled={locked || still}
          onClick={() => onFlag(!question.flagged)}
        />
      </div>
      {question.html && (
        <div id={textId}>
          <HtmlContent
            html={question.html}
            lines={null}
            className="text-body-l"
            onElement={onElement}
          />
        </div>
      )}
      {aside && !disabled && (
        <Banner
          tone="info"
          icon="history"
          action={
            <Button variant="text" size="sm" onClick={onTakeBack}>
              {t('quiz.takeBack')}
            </Button>
          }
          dismissLabel={t('common.dismiss')}
          onDismiss={onDropAside}
        >
          {t('quiz.aside')}
        </Banner>
      )}
      {input && (
        <Control
          question={question}
          input={input}
          textId={question.html ? textId : undefined}
          draft={draft}
          onDraft={onDraft}
          disabled={disabled}
          container={element}
          onAttach={onAttach}
          busy={busy}
        />
      )}
      {refused && (
        <p role="alert" className="m-0 text-body-m text-error">
          {t('quiz.refused')}
        </p>
      )}
      {question.validationError && (
        <p role="alert" className="m-0 text-body-m text-error">
          {question.validationError}
        </p>
      )}
      {checked && look && (
        <div
          data-feedback
          tabIndex={-1}
          className="flex flex-col gap-2 rounded-lg bg-surface-container-high p-3 outline-none"
        >
          {showState && (
            <p className={`m-0 flex items-center gap-2 text-label-l ${look.tone}`}>
              <Icon name={look.icon} size={20} />
              {t(`quiz.state.${question.state}`)}
            </p>
          )}
          {question.feedbackHtml && (
            <HtmlContent html={question.feedbackHtml} lines={null} className="text-body-m" />
          )}
          {question.rightAnswerHtml && (
            <HtmlContent html={question.rightAnswerHtml} lines={null} className="text-body-m" />
          )}
        </div>
      )}
      {(question.canCheck || question.canTryAgain) && !locked && (
        <div className="flex flex-wrap items-center gap-3">
          {question.canCheck && (
            <Button
              variant="tonal"
              icon="check"
              loading={busy}
              disabled={still}
              onClick={() => {
                acted.current = 'check'
                onCheck()
              }}
            >
              {t('quiz.check')}
            </Button>
          )}
          {question.canTryAgain && (
            <Button
              variant="tonal"
              icon="restartAlt"
              loading={busy}
              disabled={still}
              data-try-again
              onClick={() => {
                acted.current = 'tryAgain'
                onTryAgain()
              }}
            >
              {t('quiz.tryAgain')}
            </Button>
          )}
          {question.triesLeft !== null && (
            <span className="text-body-m text-on-surface-variant">
              {t('quiz.triesLeft', { count: question.triesLeft })}
            </span>
          )}
        </div>
      )}
    </fieldset>
  )
}

function Control({
  question,
  input,
  textId,
  draft,
  onDraft,
  disabled,
  container,
  onAttach,
  busy,
}: {
  question: CvQuizQuestion
  input: CvQuizInput
  /** The question's text, which describes a box that is only called "Answer". */
  textId: string | undefined
  draft: Draft
  onDraft: (draft: Draft) => void
  disabled: boolean
  container: HTMLDivElement | null
  onAttach: (keep: string[], files: File[]) => void
  busy: boolean
}) {
  switch (input.kind) {
    case 'oneChoice':
    case 'severalChoices':
      return <Choices input={input} draft={draft} onDraft={onDraft} disabled={disabled} />
    case 'text':
      return (
        <TextAnswer
          question={question}
          input={input}
          textId={input.inline ? undefined : textId}
          draft={draft}
          onDraft={onDraft}
          disabled={disabled}
          container={container}
        />
      )
    case 'essay':
      return (
        <Essay
          input={input}
          textId={textId}
          draft={draft}
          onDraft={onDraft}
          disabled={disabled}
          onAttach={onAttach}
          busy={busy}
        />
      )
    case 'matching':
      return <Matching input={input} draft={draft} onDraft={onDraft} disabled={disabled} />
    case 'ordering':
      return <Ordering input={input} draft={draft} onDraft={onDraft} disabled={disabled} />
    case 'gaps':
      return (
        <Gaps
          input={input}
          draft={draft}
          onDraft={onDraft}
          disabled={disabled}
          container={container}
        />
      )
    default:
      return null
  }
}

/** One answer (radios) or several (checkboxes), numbered as the teacher set; Clear my choice. */
function Choices({
  input,
  draft,
  onDraft,
  disabled,
}: {
  input: CvQuizInput
  draft: Draft
  onDraft: (draft: Draft) => void
  disabled: boolean
}) {
  const { t } = useTranslation()
  const name = useId()
  const several = input.kind === 'severalChoices'
  const chosen = several ? (draft.choices ?? []) : draft.choice ? [draft.choice] : []
  return (
    <div className="flex flex-col gap-1">
      <div className="cp-list">
        {(input.options ?? []).map((option) => {
          const on = chosen.includes(option.value)
          return (
            <label
              key={option.value}
              className={`cp-item cp-state items-start py-3 ${disabled ? '' : 'cursor-pointer'} ${
                // A disabled radio hardly shows it's checked: the row says it.
                disabled && on ? 'cp-item--selected' : ''
              }`}
            >
              <input
                type={several ? 'checkbox' : 'radio'}
                name={name}
                checked={on}
                disabled={disabled}
                onChange={() =>
                  onDraft(
                    several
                      ? {
                          choices: on
                            ? chosen.filter((v) => v !== option.value)
                            : [...chosen, option.value],
                        }
                      : { choice: option.value },
                  )
                }
                className="mt-1 size-5 flex-none accent-[var(--color-primary)]"
              />
              <span className="cp-item-body gap-1">
                <span className="flex gap-2 text-body-l">
                  {option.label && (
                    <span className="flex-none text-on-surface-variant">{option.label}</span>
                  )}
                  <Html html={option.html} />
                </span>
                {option.correct !== null && (
                  <span
                    className={`text-label-m ${option.correct ? 'text-success' : 'text-error'}`}
                  >
                    {option.correct ? t('quiz.state.correct') : t('quiz.state.incorrect')}
                  </span>
                )}
                {option.feedbackHtml && (
                  <Html
                    html={option.feedbackHtml}
                    className="text-body-m text-on-surface-variant"
                  />
                )}
              </span>
            </label>
          )
        })}
      </div>
      {!several && input.canClear && chosen.length > 0 && !disabled && (
        <Button
          variant="text"
          className="-ml-3 self-start"
          onClick={() => onDraft({ choice: null })}
        >
          {t('quiz.clearChoice')}
        </Button>
      )}
    </div>
  )
}

/** A word or a number (with its unit, when the question has units); in the text's gap when inline. */
function TextAnswer({
  question,
  input,
  textId,
  draft,
  onDraft,
  disabled,
  container,
}: {
  question: CvQuizQuestion
  input: CvQuizInput
  textId: string | undefined
  draft: Draft
  onDraft: (draft: Draft) => void
  disabled: boolean
  container: HTMLDivElement | null
}) {
  const { t } = useTranslation()
  const numeric = /^(numerical|calculated|calculatedsimple)$/.test(question.type)
  const field = (
    <input
      type="text"
      inputMode={numeric ? 'decimal' : undefined}
      aria-label={t('quiz.answer')}
      aria-describedby={textId}
      value={draft.text ?? ''}
      disabled={disabled}
      size={Math.max(4, Math.min(input.size ?? 20, 40))}
      onChange={(event) => onDraft({ ...draft, text: event.target.value })}
      className={`cp-field ${input.inline ? 'inline-block w-auto py-1' : 'max-w-md'}`}
    />
  )
  const units = input.units?.length ? (
    <select
      aria-label={t('quiz.unit')}
      value={draft.unit ?? ''}
      disabled={disabled}
      onChange={(event) => onDraft({ ...draft, unit: event.target.value || null })}
      className="cp-field w-auto"
    >
      <option value="">{t('quiz.chooseUnit')}</option>
      {input.units.map((unit) => (
        <option key={unit} value={unit}>
          {unit}
        </option>
      ))}
    </select>
  ) : null
  const gap = input.inline ? container?.querySelector<HTMLElement>('[data-cp-gap="answer"]') : null
  if (gap) return createPortal(field, gap)
  return (
    <div
      className={`flex flex-wrap items-center gap-2 ${input.unitsBefore ? 'flex-row-reverse justify-end' : ''}`}
    >
      {field}
      {units}
    </div>
  )
}

/**
 * An essay: text as the teacher set it (editor or plain text, monospaced for code), the word limits,
 * and attachments (kept files can be taken out, new ones added; they save at once).
 */
function Essay({
  input,
  textId,
  draft,
  onDraft,
  disabled,
  onAttach,
  busy,
}: {
  input: CvQuizInput
  textId: string | undefined
  draft: Draft
  onDraft: (draft: Draft) => void
  disabled: boolean
  onAttach: (keep: string[], files: File[]) => void
  busy: boolean
}) {
  const { t } = useTranslation()
  const bytes = useBytes()
  const picker = useRef<HTMLInputElement>(null)
  const noteId = useId()
  const essay = input.essay
  if (!essay) return null
  const editor = essay.format === 'editor'
  // What the editor here can't hold stays on Campus Virtual until the student changes the answer.
  // Pictures added on the website: this editor would lose them, so the text is changed there.
  const fixed = disabled || essay.textHasEmbeddedFiles
  const note = disabled
    ? null
    : essay.textHasEmbeddedFiles
      ? t('quiz.essay.embedded')
      : editor && hasMoreFormatting(essay.text)
        ? t('quiz.essay.moreFormatting')
        : null
  const describedBy = [textId, note && noteId].filter(Boolean).join(' ') || undefined
  const words = countWords(editor ? htmlToPlain(draft.text ?? '') : (draft.text ?? ''))
  const limits = [
    essay.minWords ? t('quiz.essay.min', { count: essay.minWords }) : null,
    essay.maxWords ? t('quiz.essay.max', { count: essay.maxWords }) : null,
  ]
    .filter(Boolean)
    .join(', ')
  const over = essay.maxWords !== null && words > essay.maxWords
  const kept = essay.files.map((file) => file.fileId)
  const rules = essay.attachments
  return (
    <div className="flex flex-col gap-3">
      {essay.format !== 'none' && (
        <div className="flex flex-col gap-1">
          {note && (
            <p id={noteId} className="m-0 text-body-s text-on-surface-variant">
              {note}
            </p>
          )}
          {/* The teacher's choice: the small editor, or plain text (monospaced for code). */}
          {editor ? (
            <RichText
              value={draft.text ?? ''}
              onChange={(html) => onDraft({ text: html })}
              label={t('quiz.essay.label')}
              describedBy={describedBy}
              disabled={fixed}
              lines={essay.lines}
            />
          ) : (
            <textarea
              aria-label={t('quiz.essay.label')}
              aria-describedby={describedBy}
              rows={Math.max(4, Math.min(essay.lines, 20))}
              value={draft.text ?? ''}
              disabled={fixed}
              onChange={(event) => onDraft({ text: event.target.value })}
              className={`cp-field resize-y ${essay.format === 'monospaced' ? 'font-mono' : ''}`}
            />
          )}
          <p
            className={`m-0 text-body-s tabular-nums ${over ? 'text-error' : 'text-on-surface-variant'}`}
          >
            {limits
              ? t('quiz.essay.countWithLimits', { count: words, limits })
              : t('quiz.essay.count', { count: words })}
          </p>
        </div>
      )}
      {rules && (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-label-l">{t('quiz.essay.files')}</p>
          <p className="m-0 text-body-s text-on-surface-variant">
            {[
              t('quiz.essay.filesMax', { count: rules.max }),
              rules.maxBytes ? t('quiz.essay.filesSize', { size: bytes(rules.maxBytes) }) : null,
              rules.types.length ? rules.types.join(', ') : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {essay.files.length > 0 && (
            <ul className="cp-list">
              {essay.files.map((file) => (
                <li key={file.fileId} className="cp-item">
                  <span className="cp-item-lead">
                    <Icon name="attachFile" />
                  </span>
                  <span className="cp-item-body">
                    <span className="text-body-l [overflow-wrap:anywhere]">{file.name}</span>
                    {file.size !== null && (
                      <span className="text-body-s text-on-surface-variant">
                        {bytes(file.size)}
                      </span>
                    )}
                  </span>
                  {!disabled && (
                    <IconButton
                      icon="close"
                      label={t('quiz.essay.remove', { name: file.name })}
                      disabled={busy}
                      onClick={() =>
                        onAttach(
                          kept.filter((id) => id !== file.fileId),
                          [],
                        )
                      }
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {!disabled && (rules.max <= 0 || essay.files.length < rules.max) && (
            <>
              <input
                ref={picker}
                type="file"
                multiple
                hidden
                accept={rules.types.length ? rules.types.join(',') : undefined}
                onChange={(event) => {
                  const files = [...(event.target.files ?? [])]
                  event.target.value = ''
                  if (files.length) onAttach(kept, files)
                }}
              />
              <Button
                variant="tonal"
                icon="add"
                className="self-start"
                loading={busy}
                onClick={() => picker.current?.click()}
              >
                {t('quiz.essay.add')}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** A select per stem, labelled by it (§6.6 match). */
function Matching({
  input,
  draft,
  onDraft,
  disabled,
}: {
  input: CvQuizInput
  draft: Draft
  onDraft: (draft: Draft) => void
  disabled: boolean
}) {
  const { t } = useTranslation()
  const parts = draft.parts ?? {}
  return (
    <div className="flex flex-col gap-2">
      {(input.stems ?? []).map((stem) => (
        <label key={stem.id} className="flex flex-wrap items-center justify-between gap-2">
          <Html html={stem.html} className="min-w-0 flex-1 text-body-l" />
          <select
            value={parts[stem.id]?.[0] ?? ''}
            disabled={disabled}
            onChange={(event) =>
              onDraft({
                parts: { ...parts, [stem.id]: event.target.value ? [event.target.value] : [] },
              })
            }
            className={`cp-field w-auto min-w-40 ${
              stem.correct === null
                ? ''
                : stem.correct
                  ? 'ring-2 ring-success'
                  : 'ring-2 ring-error'
            }`}
          >
            <option value="">{t('quiz.choose')}</option>
            {(input.options ?? []).map((option) => (
              <option key={option.value} value={option.value}>
                {new DOMParser().parseFromString(option.html, 'text/html').body.textContent}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  )
}

/**
 * Put in order (§6.6 ordering): ↑ and ↓ on every item, the new position said aloud. The order shown
 * counts as the answer, as on Campus Virtual.
 */
function Ordering({
  input,
  draft,
  onDraft,
  disabled,
}: {
  input: CvQuizInput
  draft: Draft
  onDraft: (draft: Draft) => void
  disabled: boolean
}) {
  const { t } = useTranslation()
  const [said, setSaid] = useState('')
  const list = useRef<HTMLOListElement>(null)
  const items = new Map((input.items ?? []).map((item) => [item.key, item]))
  const order = (draft.order ?? []).filter((key) => items.has(key))
  const text = (key: string) =>
    new DOMParser().parseFromString(items.get(key)?.html ?? '', 'text/html').body.textContent ?? ''
  const reorder = (from: number, to: number) => {
    const next = [...order]
    const [key] = next.splice(from, 1)
    next.splice(to, 0, key)
    onDraft({ order: next })
    return next
  }
  const move = (from: number, to: number) => {
    const next = reorder(from, to)
    setSaid(t('quiz.moved', { item: text(next[to]), position: to + 1, count: next.length }))
  }
  // Dragging: the row takes a neighbour's place once the pointer passes the neighbour's middle.
  const dragOver = (key: string, clientY: number) => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-order-key]') ?? [])]
    const at = order.indexOf(key)
    const above = rows[at - 1]?.getBoundingClientRect()
    const below = rows[at + 1]?.getBoundingClientRect()
    if (above && clientY < above.top + above.height / 2) reorder(at, at - 1)
    else if (below && clientY > below.top + below.height / 2) reorder(at, at + 1)
  }
  return (
    <>
      <VisuallyHidden live>{said}</VisuallyHidden>
      <ol ref={list} className="cp-list m-0 list-none p-0">
        {order.map((key, index) => (
          <OrderingRow
            key={key}
            itemKey={key}
            index={index}
            count={order.length}
            html={items.get(key)?.html ?? ''}
            text={text(key)}
            disabled={disabled}
            onMove={move}
            onDragOver={dragOver}
            onDropped={() =>
              setSaid(
                t('quiz.moved', {
                  item: text(key),
                  position: order.indexOf(key) + 1,
                  count: order.length,
                }),
              )
            }
          />
        ))}
      </ol>
    </>
  )
}

/**
 * One item of an ordering question: dragged by its handle (mouse, pen or touch; the others make
 * room on a spring), or moved with its ↑ and ↓ buttons (the keyboard's and screen readers' way).
 */
function OrderingRow({
  itemKey,
  index,
  count,
  html,
  text,
  disabled,
  onMove,
  onDragOver,
  onDropped,
}: {
  itemKey: string
  index: number
  count: number
  html: string
  text: string
  disabled: boolean
  onMove: (from: number, to: number) => void
  onDragOver: (key: string, clientY: number) => void
  onDropped: () => void
}) {
  const { t } = useTranslation()
  const controls = useDragControls()
  return (
    <m.li
      data-order-key={itemKey}
      layout="position"
      drag={disabled ? false : 'y'}
      dragListener={false}
      dragControls={controls}
      dragSnapToOrigin
      dragMomentum={false}
      dragElastic={0.08}
      onDrag={(event) => {
        if ('clientY' in event) onDragOver(itemKey, event.clientY)
      }}
      onDragEnd={onDropped}
      whileDrag={{ scale: 1.02, zIndex: 2, boxShadow: '0 6px 18px rgba(0, 0, 0, 0.45)' }}
      transition={springs.spatialFast}
      className="cp-item relative"
    >
      {!disabled && (
        // The pointer's way; the keyboard has the buttons.
        <span
          aria-hidden="true"
          onPointerDown={(event) => {
            event.preventDefault()
            controls.start(event)
          }}
          className="grid size-8 flex-none cursor-grab touch-none place-items-center rounded-full text-on-surface-variant active:cursor-grabbing"
        >
          <Icon name="dragIndicator" size={20} />
        </span>
      )}
      <span className="cp-item-lead text-label-l text-on-surface-variant tabular-nums">
        {index + 1}
      </span>
      <span className="cp-item-body">
        <Html html={html} className="text-body-l" />
      </span>
      {!disabled && (
        <span className="flex flex-none">
          <IconButton
            icon="keyboardArrowUp"
            label={t('quiz.moveUp', { item: text })}
            disabled={index === 0}
            onClick={() => onMove(index, index - 1)}
          />
          <IconButton
            icon="keyboardArrowDown"
            label={t('quiz.moveDown', { item: text })}
            disabled={index === count - 1}
            onClick={() => onMove(index, index + 1)}
          />
        </span>
      )}
    </m.li>
  )
}

/**
 * The gaps of a cloze, a gap select or drag words (§6.6): each control in its place in the text.
 * A drop gap is a button with a menu of the words that fit it (the drag path's equivalent).
 */
function Gaps({
  input,
  draft,
  onDraft,
  disabled,
  container,
}: {
  input: CvQuizInput
  draft: Draft
  onDraft: (draft: Draft) => void
  disabled: boolean
  container: HTMLDivElement | null
}) {
  const { t } = useTranslation()
  const gaps = input.gaps ?? []
  const parts = draft.parts ?? {}
  const set = (id: string, values: string[]) => onDraft({ parts: { ...parts, [id]: values } })
  const placed = (value: string, group: number | null, except: string) =>
    gaps.some(
      (gap) => gap.id !== except && gap.group === group && (parts[gap.id] ?? []).includes(value),
    )
  // A word being dragged: the blanks it fits show where it can go, the one under it stands out.
  const [dragging, setDragging] = useState<{ group: number; over: string | null } | null>(null)
  const drops = gaps.filter((gap) => gap.kind === 'drop')
  const gapAt = (x: number, y: number, group: number) => {
    for (const element of document.elementsFromPoint(x, y)) {
      const host = element.closest<HTMLElement>('[data-drop-gap]')
      if (host && Number(host.dataset.group) === group) return host.dataset.dropGap ?? null
    }
    return null
  }
  const tray = (input.dragChoices ?? []).filter(
    (choice) => choice.infinite || !placed(choice.value, choice.group, ''),
  )
  return (
    <>
      {drops.length > 0 && !disabled && (
        // The pointer's way to fill a blank; each blank's menu is the keyboard's.
        <div className="flex flex-col gap-2 rounded-lg bg-surface-container-high p-3">
          <p className="m-0 text-body-s text-on-surface-variant">{t('quiz.dragHint')}</p>
          <div aria-hidden="true" className="flex flex-wrap gap-2">
            {tray.map((choice) => (
              <m.span
                key={`${choice.group}-${choice.value}`}
                drag
                dragSnapToOrigin
                dragMomentum={false}
                whileDrag={{ scale: 1.06, zIndex: 10 }}
                transition={springs.spatialFast}
                onDragStart={() => setDragging({ group: choice.group, over: null })}
                onDrag={(event) => {
                  if (!('clientX' in event)) return
                  const over = gapAt(event.clientX, event.clientY, choice.group)
                  setDragging((current) =>
                    current && current.over !== over ? { ...current, over } : current,
                  )
                }}
                onDragEnd={(event) => {
                  setDragging(null)
                  if (!('clientX' in event)) return
                  const target = gapAt(event.clientX, event.clientY, choice.group)
                  if (target) set(target, [choice.value])
                }}
                className={`relative cursor-grab touch-none rounded-sm px-3 py-1 text-body-l select-none active:cursor-grabbing ${
                  choice.group % 2
                    ? 'bg-secondary-container text-on-secondary-container'
                    : 'bg-tertiary-container text-on-tertiary-container'
                }`}
              >
                <Html html={choice.html} />
              </m.span>
            ))}
          </div>
        </div>
      )}
      {gaps.map((gap, index) => {
        const host = container?.querySelector<HTMLElement>(`[data-cp-gap="${CSS.escape(gap.id)}"]`)
        const control = (
          <GapControl
            gap={gap}
            index={index}
            count={gaps.length}
            values={parts[gap.id] ?? []}
            onChange={(values) => set(gap.id, values)}
            dragChoices={(input.dragChoices ?? []).filter(
              (choice) =>
                choice.group === gap.group &&
                (choice.infinite || !placed(choice.value, gap.group, gap.id)),
            )}
            allChoices={input.dragChoices ?? []}
            disabled={disabled}
            target={
              dragging?.group === gap.group ? (dragging.over === gap.id ? 'over' : 'fits') : null
            }
          />
        )
        return host ? (
          <Portal key={gap.id} host={host}>
            {control}
          </Portal>
        ) : (
          <span key={gap.id}>{control}</span>
        )
      })}
    </>
  )
}

function Portal({ host, children }: { host: HTMLElement; children: ReactNode }) {
  return createPortal(children, host)
}

function GapControl({
  gap,
  index,
  count,
  values,
  onChange,
  dragChoices,
  allChoices,
  disabled,
  target = null,
}: {
  gap: CvQuizGap
  index: number
  count: number
  values: string[]
  onChange: (values: string[]) => void
  dragChoices: { value: string; group: number; html: string }[]
  allChoices: { value: string; group: number; html: string }[]
  disabled: boolean
  /** A word being dragged fits this blank, or is over it. */
  target?: 'fits' | 'over' | null
}) {
  const { t } = useTranslation()
  const label = t('quiz.gap', { n: index + 1, count })
  const ring = gap.correct === null ? '' : gap.correct ? 'ring-2 ring-success' : 'ring-2 ring-error'
  const textOf = (html: string) =>
    new DOMParser().parseFromString(html, 'text/html').body.textContent ?? ''
  switch (gap.kind) {
    case 'text':
      return (
        <input
          type="text"
          aria-label={label}
          value={values[0] ?? ''}
          disabled={disabled}
          size={Math.max(4, Math.min((gap.size ?? 8) + 2, 40))}
          onChange={(event) => onChange([event.target.value])}
          className={`cp-field mx-1 inline-block w-auto py-1 align-baseline ${ring}`}
        />
      )
    case 'select':
      return (
        <select
          aria-label={label}
          value={values[0] ?? ''}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value ? [event.target.value] : [])}
          className={`cp-field mx-1 inline-block w-auto py-1 align-baseline ${ring}`}
        >
          <option value="">{t('quiz.choose')}</option>
          {gap.options.map((option) => (
            <option key={option.value} value={option.value}>
              {textOf(option.html)}
            </option>
          ))}
        </select>
      )
    case 'radio':
    case 'checkbox':
      return (
        <span
          role="group"
          aria-label={label}
          className={`mx-1 inline-flex flex-wrap gap-3 align-baseline ${ring}`}
        >
          {gap.options.map((option) => {
            const on = values.includes(option.value)
            return (
              <label key={option.value} className="inline-flex items-center gap-1.5">
                <input
                  type={gap.kind}
                  checked={on}
                  disabled={disabled}
                  onChange={() =>
                    onChange(
                      gap.kind === 'radio'
                        ? [option.value]
                        : on
                          ? values.filter((v) => v !== option.value)
                          : [...values, option.value],
                    )
                  }
                  className="size-4 accent-[var(--color-primary)]"
                />
                <Html html={option.html} />
              </label>
            )
          })}
        </span>
      )
    case 'drop': {
      const chosen = allChoices.find((c) => c.group === gap.group && c.value === values[0])
      return (
        <span
          data-drop-gap={gap.id}
          data-group={gap.group ?? ''}
          className={`mx-1 inline-flex items-center gap-0.5 rounded-sm pl-2 align-baseline transition-colors ${ring} ${
            target === 'over'
              ? 'bg-primary-container text-on-primary-container outline-2 outline-primary'
              : target === 'fits'
                ? 'bg-surface-container-highest outline-2 outline-outline outline-dashed'
                : 'bg-surface-container-highest'
          }`}
        >
          <span className="text-body-l">{chosen ? textOf(chosen.html) : t('quiz.gapEmpty')}</span>
          {!disabled && (
            <MenuButton
              label={
                chosen ? t('quiz.gapChange', { gap: label }) : t('quiz.gapFill', { gap: label })
              }
              icon="keyboardArrowDown"
              entries={[
                ...dragChoices.map((choice) => ({
                  label: textOf(choice.html),
                  onSelect: () => onChange([choice.value]),
                })),
                ...(chosen
                  ? [
                      {
                        label: t('quiz.gapClear'),
                        icon: 'close' as const,
                        onSelect: () => onChange([]),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </span>
      )
    }
    default:
      return null
  }
}
