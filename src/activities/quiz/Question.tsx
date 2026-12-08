import { useCallback, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { CvQuizGap, CvQuizInput, CvQuizQuestion } from '../../api/useCvQuizzes'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { IconButton } from '../../components/IconButton'
import { MenuButton } from '../../components/Menu'
import { VisuallyHidden } from '../../components/VisuallyHidden'
import { useBytes } from '../../i18n/bytes'
import { HtmlContent } from '../assign/Intro'
import { wordCount, type Draft } from './answers'
import { STATE_LOOK } from './looks'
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
  onDraft,
  locked,
  onFlag,
  onCheck,
  onTryAgain,
  onAttach,
  busy,
}: {
  question: CvQuizQuestion
  draft: Draft
  onDraft: (draft: Draft) => void
  /** Time's up, or the attempt can't take answers: nothing changes. */
  locked: boolean
  onFlag: (flagged: boolean) => void
  onCheck: () => void
  onTryAgain: () => void
  onAttach: (keep: string[], files: File[]) => void
  busy: boolean
}) {
  const { t } = useTranslation()
  const marks = useMarks()
  const legendId = useId()
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const onElement = useCallback((el: HTMLDivElement | null) => setElement(el), [])
  const input = question.input
  const disabled = locked || !input || input.readOnly
  const description = question.type === 'description'
  const look = STATE_LOOK[question.state]
  const checked = question.feedbackHtml !== null || question.rightAnswerHtml !== null

  if (question.blockedByPrevious)
    return (
      <section className="rounded-xl bg-surface-container p-4">
        <p className="m-0 text-body-m text-on-surface-variant">{t('quiz.blocked')}</p>
      </section>
    )

  if (description) return <HtmlContent html={question.html} lines={null} className="text-body-l" />

  return (
    <fieldset
      className="m-0 flex min-w-0 flex-col gap-3 rounded-xl border-0 bg-surface-container p-4"
      aria-labelledby={legendId}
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
          disabled={locked}
          onClick={() => onFlag(!question.flagged)}
        />
      </div>
      {question.html && (
        <HtmlContent
          html={question.html}
          lines={null}
          className="text-body-l"
          onElement={onElement}
        />
      )}
      {input && (
        <Control
          question={question}
          input={input}
          draft={draft}
          onDraft={onDraft}
          disabled={disabled}
          container={element}
          onAttach={onAttach}
          busy={busy}
        />
      )}
      {question.validationError && (
        <p role="alert" className="m-0 text-body-m text-error">
          {question.validationError}
        </p>
      )}
      {checked && look && (
        <div className="flex flex-col gap-2 rounded-lg bg-surface-container-high p-3">
          <p className={`m-0 flex items-center gap-2 text-label-l ${look.tone}`}>
            <Icon name={look.icon} size={20} />
            {t(`quiz.state.${question.state}`)}
          </p>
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
            <Button variant="tonal" icon="check" loading={busy} onClick={onCheck}>
              {t('quiz.check')}
            </Button>
          )}
          {question.canTryAgain && (
            <Button variant="tonal" icon="restartAlt" loading={busy} onClick={onTryAgain}>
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
  draft,
  onDraft,
  disabled,
  container,
  onAttach,
  busy,
}: {
  question: CvQuizQuestion
  input: CvQuizInput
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
              className={`cp-item cp-state items-start py-3 ${disabled ? '' : 'cursor-pointer'}`}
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
  draft,
  onDraft,
  disabled,
  container,
}: {
  question: CvQuizQuestion
  input: CvQuizInput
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
  draft,
  onDraft,
  disabled,
  onAttach,
  busy,
}: {
  input: CvQuizInput
  draft: Draft
  onDraft: (draft: Draft) => void
  disabled: boolean
  onAttach: (keep: string[], files: File[]) => void
  busy: boolean
}) {
  const { t } = useTranslation()
  const bytes = useBytes()
  const picker = useRef<HTMLInputElement>(null)
  const essay = input.essay
  if (!essay) return null
  const words = wordCount(draft.text ?? '')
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
          <textarea
            aria-label={t('quiz.essay.label')}
            rows={Math.max(4, Math.min(essay.lines, 20))}
            value={draft.text ?? ''}
            disabled={disabled}
            onChange={(event) => onDraft({ text: event.target.value })}
            className={`cp-field resize-y ${essay.format === 'monospaced' ? 'font-mono' : ''}`}
          />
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
  const items = new Map((input.items ?? []).map((item) => [item.key, item]))
  const order = (draft.order ?? []).filter((key) => items.has(key))
  const text = (key: string) =>
    new DOMParser().parseFromString(items.get(key)?.html ?? '', 'text/html').body.textContent ?? ''
  const move = (from: number, to: number) => {
    const next = [...order]
    const [key] = next.splice(from, 1)
    next.splice(to, 0, key)
    onDraft({ order: next })
    setSaid(t('quiz.moved', { item: text(key), position: to + 1, count: next.length }))
  }
  return (
    <>
      <VisuallyHidden live>{said}</VisuallyHidden>
      <ol className="cp-list m-0 list-none p-0">
        {order.map((key, index) => (
          <li key={key} className="cp-item">
            <span className="cp-item-lead text-label-l text-on-surface-variant tabular-nums">
              {index + 1}
            </span>
            <span className="cp-item-body">
              <Html html={items.get(key)?.html ?? ''} className="text-body-l" />
            </span>
            {!disabled && (
              <span className="flex flex-none">
                <IconButton
                  icon="keyboardArrowUp"
                  label={t('quiz.moveUp', { item: text(key) })}
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                />
                <IconButton
                  icon="keyboardArrowDown"
                  label={t('quiz.moveDown', { item: text(key) })}
                  disabled={index === order.length - 1}
                  onClick={() => move(index, index + 1)}
                />
              </span>
            )}
          </li>
        ))}
      </ol>
    </>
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
  const gaps = input.gaps ?? []
  const parts = draft.parts ?? {}
  const set = (id: string, values: string[]) => onDraft({ parts: { ...parts, [id]: values } })
  const placed = (value: string, group: number | null, except: string) =>
    gaps.some(
      (gap) => gap.id !== except && gap.group === group && (parts[gap.id] ?? []).includes(value),
    )
  return (
    <>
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
}: {
  gap: CvQuizGap
  index: number
  count: number
  values: string[]
  onChange: (values: string[]) => void
  dragChoices: { value: string; group: number; html: string }[]
  allChoices: { value: string; group: number; html: string }[]
  disabled: boolean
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
          className={`mx-1 inline-flex items-center gap-0.5 rounded-sm bg-surface-container-highest pl-2 align-baseline ${ring}`}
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
