import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { CvQuestionnaireQuestion } from '../../api/useCvQuestionnaires'
import { Icon } from '../../components/Icon'
import { htmlToPlain } from '../quiz/answers'
import { losesFormatting, type Draft } from './answers'

/** What the API said is wrong with a question's answer. */
export type Problem = 'required' | 'answer' | 'tooLong'

/** A Campus Virtual fragment the API sanitised (a question, an option), inline. */
function Html({ html, className }: { html: string; className?: string }) {
  // Sanitised by the API (HtmlSanitizer: no scripts, event handlers, frames or forms).
  return (
    <span className={`cp-html ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: html }} />
  )
}

/**
 * One question of a questionnaire page (api #105), by its kind: choices as rows (an "other"
 * option opens its own text), a list, a rating as rows of choices (an Osgood scale with its two
 * ends), a slider with its labels, a text, an essay, a number, a date. Its number, "Required" and
 * what's wrong with the answer, tied to it for screen readers. A label is the teacher's text only.
 */
export function QuestionnaireQuestion({
  question,
  draft,
  onDraft,
  problem,
  disabled,
}: {
  question: CvQuestionnaireQuestion
  draft: Draft | undefined
  onDraft: (draft: Draft) => void
  problem: Problem | null
  disabled: boolean
}) {
  const { t } = useTranslation()
  const promptId = useId()
  const errorId = useId()
  if (question.kind === 'label')
    return <Html html={question.html} className="block text-body-l text-on-surface-variant" />

  const describedBy = problem ? errorId : undefined
  return (
    <div
      role="group"
      aria-labelledby={promptId}
      aria-describedby={describedBy}
      data-question={question.id ?? undefined}
      tabIndex={-1}
      className={`flex flex-col gap-3 rounded-xl bg-surface-container p-4 outline-none ${
        problem ? 'ring-2 ring-error' : ''
      }`}
    >
      <div id={promptId} className="flex flex-col gap-1">
        <span className="flex items-start gap-2 text-body-l">
          {question.number && (
            <span className="flex-none text-on-surface-variant tabular-nums">
              {t('questionnaire.number', { number: question.number })}
            </span>
          )}
          <Html html={question.html} className="min-w-0" />
        </span>
        {question.required && (
          <span className="text-label-m text-on-surface-variant">
            {t('questionnaire.required')}
          </span>
        )}
      </div>
      {problem && (
        <p id={errorId} className="m-0 flex items-start gap-1.5 text-body-m text-error">
          <Icon name="error" size={18} className="mt-0.5 flex-none" />
          {t(`questionnaire.problem.${problem}`)}
        </p>
      )}
      <Answer
        question={question}
        draft={draft ?? {}}
        onDraft={onDraft}
        disabled={disabled}
        labelledBy={promptId}
        invalid={!!problem}
      />
      {question.answerHasFormatting && (
        <p role="status" className="m-0 text-body-s text-on-surface-variant empty:hidden">
          {losesFormatting(question, draft) && t('questionnaire.losesFormatting')}
        </p>
      )}
    </div>
  )
}

function Answer({
  question,
  draft,
  onDraft,
  disabled,
  labelledBy,
  invalid,
}: {
  question: CvQuestionnaireQuestion
  draft: Draft
  onDraft: (draft: Draft) => void
  disabled: boolean
  labelledBy: string
  invalid: boolean
}) {
  const { t } = useTranslation()
  const field = {
    'aria-labelledby': labelledBy,
    'aria-invalid': invalid || undefined,
    disabled,
  }
  switch (question.kind) {
    case 'yesNo':
    case 'oneChoice':
    case 'severalChoices':
      return <Choices question={question} draft={draft} onDraft={onDraft} disabled={disabled} />
    case 'dropdown':
      return (
        <select
          {...field}
          value={draft.value ?? ''}
          onChange={(event) => onDraft({ value: event.target.value || undefined })}
          className="cp-field max-w-md"
        >
          <option value="">{t('questionnaire.choose')}</option>
          {question.options.map((option) => (
            <option key={option.value} value={option.value}>
              {htmlToPlain(option.html)}
            </option>
          ))}
        </select>
      )
    case 'rate':
      return <Rating question={question} draft={draft} onDraft={onDraft} disabled={disabled} />
    case 'slider':
      return <Slider question={question} draft={draft} onDraft={onDraft} field={field} />
    case 'essay':
      return (
        <textarea
          {...field}
          rows={5}
          value={draft.value ?? ''}
          onChange={(event) => onDraft({ value: event.target.value })}
          className="cp-field resize-y"
        />
      )
    case 'number':
      return (
        <input
          {...field}
          inputMode="decimal"
          value={draft.value ?? ''}
          onChange={(event) => onDraft({ value: event.target.value })}
          className="cp-field max-w-48 tabular-nums"
        />
      )
    case 'date':
      return (
        <input
          {...field}
          type="date"
          value={draft.value ?? ''}
          onChange={(event) => onDraft({ value: event.target.value })}
          className="cp-field max-w-56"
        />
      )
    default:
      return (
        <input
          {...field}
          value={draft.value ?? ''}
          onChange={(event) => onDraft({ value: event.target.value })}
          className="cp-field"
        />
      )
  }
}

/** Radio or check rows; a ticked "other" option gets its text field right under it. */
function Choices({
  question,
  draft,
  onDraft,
  disabled,
}: {
  question: CvQuestionnaireQuestion
  draft: Draft
  onDraft: (draft: Draft) => void
  disabled: boolean
}) {
  const { t } = useTranslation()
  const name = useId()
  const several = question.kind === 'severalChoices'
  const chosen = several ? (draft.values ?? []) : draft.value ? [draft.value] : []
  return (
    <div className="cp-list" role={several ? undefined : 'radiogroup'}>
      {question.options.map((option) => {
        const on = chosen.includes(option.value)
        return (
          <div key={option.value}>
            <label
              className={`cp-item cp-state items-start py-3 ${disabled ? '' : 'cursor-pointer'} ${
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
                          ...draft,
                          values: on
                            ? chosen.filter((value) => value !== option.value)
                            : [...chosen, option.value],
                        }
                      : { value: option.value, other: option.other ? draft.other : undefined },
                  )
                }
                className="mt-1 size-5 flex-none accent-[var(--color-primary)]"
              />
              <span className="cp-item-body">
                <Html html={option.html} className="text-body-l" />
              </span>
            </label>
            {option.other && on && (
              <div className="bg-surface-container-high px-4 pb-3 pl-13">
                <input
                  aria-label={t('questionnaire.otherText', { option: htmlToPlain(option.html) })}
                  value={draft.other ?? ''}
                  disabled={disabled}
                  onChange={(event) => onDraft({ ...draft, other: event.target.value })}
                  className="cp-field"
                />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * A rating: one row of choices per item (its name, or an Osgood scale's two ends either side),
 * the columns as pills that wrap on a phone. N/A sits apart.
 */
function Rating({
  question,
  draft,
  onDraft,
  disabled,
}: {
  question: CvQuestionnaireQuestion
  draft: Draft
  onDraft: (draft: Draft) => void
  disabled: boolean
}) {
  const name = useId()
  return (
    <div className="flex flex-col gap-4">
      {question.rows.map((row) => {
        const rowId = `${name}-${row.id}`
        const ends = row.leftLabel !== null || row.rightLabel !== null
        const pick = (value: string) => onDraft({ rows: { ...draft.rows, [row.id]: value } })
        const pills = (
          <div className="flex flex-wrap items-center gap-2">
            {question.columns.map((column) => (
              <Pill
                key={column.value}
                name={rowId}
                label={column.label}
                checked={draft.rows?.[row.id] === column.value}
                disabled={disabled}
                apart={column.notApplicable}
                onPick={() => pick(column.value)}
              />
            ))}
          </div>
        )
        return (
          <div key={row.id} role="radiogroup" aria-labelledby={`${rowId}-label`}>
            {ends ? (
              <>
                <span id={`${rowId}-label`} className="sr-only">
                  {[row.leftLabel, htmlToPlain(row.html), row.rightLabel]
                    .filter(Boolean)
                    .join(' – ')}
                </span>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <End>{row.leftLabel}</End>
                  {pills}
                  <End>{row.rightLabel}</End>
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-2">
                <span id={`${rowId}-label`} className="text-body-m">
                  <Html html={row.html} />
                </span>
                {pills}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function End({ children }: { children: ReactNode }) {
  return <span className="text-body-m text-on-surface-variant">{children}</span>
}

/** A choice as a pill: the radio is the real control (arrow keys move within the row). */
function Pill({
  name,
  label,
  checked,
  disabled,
  apart,
  onPick,
}: {
  name: string
  label: string
  checked: boolean
  disabled: boolean
  apart: boolean
  onPick: () => void
}) {
  return (
    <label
      className={`cp-state relative inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border px-3 text-label-l tabular-nums has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-secondary ${
        checked
          ? 'border-transparent bg-secondary-container text-on-secondary-container'
          : 'border-outline text-on-surface'
      } ${apart ? 'ml-2' : ''} ${disabled ? '' : 'cursor-pointer'}`}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onPick}
        className="absolute inset-0 m-0 cursor-[inherit] opacity-0"
      />
      {checked && <Icon name="check" size={16} className="mr-1" />}
      {label}
    </label>
  )
}

/** A slider with its range's labels under it and the value it's on. */
function Slider({
  question,
  draft,
  onDraft,
  field,
}: {
  question: CvQuestionnaireQuestion
  draft: Draft
  onDraft: (draft: Draft) => void
  field: { 'aria-labelledby': string; 'aria-invalid': true | undefined; disabled: boolean }
}) {
  const { t } = useTranslation()
  const slider = question.slider
  if (!slider) return null
  const value = draft.value ?? String(slider.min)
  return (
    <div className="flex flex-col gap-2">
      <input
        {...field}
        type="range"
        min={slider.min}
        max={slider.max}
        step={slider.step || 'any'}
        value={value}
        onChange={(event) => onDraft({ value: event.target.value })}
        className="w-full accent-[var(--color-primary)]"
      />
      <div className="grid grid-cols-3 gap-2 text-body-s text-on-surface-variant">
        <span>{slider.leftLabel}</span>
        <span className="text-center">{slider.centerLabel}</span>
        <span className="text-right">{slider.rightLabel}</span>
      </div>
      <p className="m-0 text-body-m tabular-nums">{t('questionnaire.sliderValue', { value })}</p>
    </div>
  )
}
