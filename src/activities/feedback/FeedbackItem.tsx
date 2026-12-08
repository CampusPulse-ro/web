import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { CvFeedbackItem } from '../../api/useCvFeedbacks'
import { Icon } from '../../components/Icon'
import type { Draft, Problem } from './answers'

/** A fragment the API sanitised (a label's text), as a block. */
function Html({ html }: { html: string }) {
  // Sanitised by the API (HtmlSanitizer: no scripts, event handlers, frames or forms).
  return <div className="cp-html text-body-l" dangerouslySetInnerHTML={{ __html: html }} />
}

/**
 * One item of a feedback page (api #107), by its kind: a label (the teacher's text), an info
 * (what Campus Virtual fills in, not editable), choices (a row of pills when Moodle lays them out
 * horizontally), a list, a rating, a number with its range, a text with its length.
 */
export function FeedbackItemView({
  item,
  draft,
  onDraft,
  problem,
  disabled,
}: {
  item: CvFeedbackItem
  draft: Draft | undefined
  onDraft: (draft: Draft) => void
  problem: Problem | null
  disabled: boolean
}) {
  const { t } = useTranslation()
  const promptId = useId()
  const errorId = useId()
  const hintId = useId()
  if (item.kind === 'label') return item.html ? <Html html={item.html} /> : null
  if (item.kind === 'info')
    return (
      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-surface-container px-4 py-3">
        <span className="text-body-m text-on-surface-variant">{item.text}</span>
        <span className="text-body-l">{item.answer?.value ?? ''}</span>
      </div>
    )

  const hint =
    item.kind === 'number' && item.min !== null && item.max !== null
      ? t('feedbackActivity.range', { min: item.min, max: item.max })
      : (item.kind === 'text' || item.kind === 'textArea') &&
          item.maxLength !== null &&
          item.maxLength < 10_000
        ? t('feedbackActivity.maxLength', { count: item.maxLength })
        : null
  const field = {
    'aria-labelledby': promptId,
    'aria-describedby':
      [problem ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined,
    'aria-invalid': problem ? true : undefined,
    disabled,
  }
  return (
    <div
      role="group"
      aria-labelledby={promptId}
      data-question={item.id}
      tabIndex={-1}
      className={`flex flex-col gap-3 rounded-xl bg-surface-container p-4 outline-none ${
        problem ? 'ring-2 ring-error' : ''
      }`}
    >
      <div className="flex flex-col gap-1">
        <span id={promptId} className="text-body-l">
          {item.number !== null && (
            <span className="mr-2 text-on-surface-variant tabular-nums">
              {t('feedbackActivity.number', { number: item.number })}
            </span>
          )}
          {item.text}
        </span>
        {item.required && (
          <span className="text-label-m text-on-surface-variant">
            {t('feedbackActivity.required')}
          </span>
        )}
        {hint && (
          <span id={hintId} className="text-body-s text-on-surface-variant">
            {hint}
          </span>
        )}
      </div>
      {problem && (
        <p id={errorId} className="m-0 flex items-start gap-1.5 text-body-m text-error">
          <Icon name="error" size={18} className="mt-0.5 flex-none" />
          {t(`feedbackActivity.problem.${problem}`)}
        </p>
      )}
      {item.kind === 'oneChoice' || item.kind === 'rated' || item.kind === 'severalChoices' ? (
        <Choices item={item} draft={draft ?? {}} onDraft={onDraft} disabled={disabled} />
      ) : item.kind === 'dropdown' ? (
        <select
          {...field}
          value={draft?.value ?? ''}
          onChange={(event) => onDraft({ value: event.target.value || undefined })}
          className="cp-field max-w-md"
        >
          <option value="">{t('feedbackActivity.choose')}</option>
          {item.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : item.kind === 'textArea' ? (
        <textarea
          {...field}
          rows={4}
          maxLength={item.maxLength ?? undefined}
          value={draft?.value ?? ''}
          onChange={(event) => onDraft({ value: event.target.value })}
          className="cp-field resize-y"
        />
      ) : (
        <input
          {...field}
          inputMode={item.kind === 'number' ? 'decimal' : undefined}
          maxLength={item.kind === 'text' ? (item.maxLength ?? undefined) : undefined}
          value={draft?.value ?? ''}
          onChange={(event) => onDraft({ value: event.target.value })}
          className={`cp-field ${item.kind === 'number' ? 'max-w-48 tabular-nums' : ''}`}
        />
      )}
    </div>
  )
}

/** Radios or checks: rows, or a row of pills when Moodle lays the options out side by side. */
function Choices({
  item,
  draft,
  onDraft,
  disabled,
}: {
  item: CvFeedbackItem
  draft: Draft
  onDraft: (draft: Draft) => void
  disabled: boolean
}) {
  const name = useId()
  const several = item.kind === 'severalChoices'
  const chosen = several ? (draft.values ?? []) : draft.value ? [draft.value] : []
  const toggle = (value: string) =>
    onDraft(
      several
        ? {
            values: chosen.includes(value)
              ? chosen.filter((item) => item !== value)
              : [...chosen, value],
          }
        : { value },
    )
  if (item.horizontal)
    return (
      <div role={several ? undefined : 'radiogroup'} className="flex flex-wrap gap-2">
        {item.options.map((option) => {
          const on = chosen.includes(option.value)
          return (
            <label
              key={option.value}
              className={`cp-state relative inline-flex min-h-10 items-center rounded-full border px-4 text-label-l has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-secondary ${
                on
                  ? 'border-transparent bg-secondary-container text-on-secondary-container'
                  : 'border-outline'
              } ${disabled ? '' : 'cursor-pointer'}`}
            >
              <input
                type={several ? 'checkbox' : 'radio'}
                name={name}
                checked={on}
                disabled={disabled}
                onChange={() => toggle(option.value)}
                className="absolute inset-0 m-0 cursor-[inherit] opacity-0"
              />
              {on && <Icon name="check" size={16} className="mr-1" />}
              {option.label}
            </label>
          )
        })}
      </div>
    )
  return (
    <div className="cp-list" role={several ? undefined : 'radiogroup'}>
      {item.options.map((option) => (
        <label
          key={option.value}
          className={`cp-item cp-state items-start py-3 ${disabled ? '' : 'cursor-pointer'}`}
        >
          <input
            type={several ? 'checkbox' : 'radio'}
            name={name}
            checked={chosen.includes(option.value)}
            disabled={disabled}
            onChange={() => toggle(option.value)}
            className="mt-1 size-5 flex-none accent-[var(--color-primary)]"
          />
          <span className="cp-item-body text-body-l">{option.label}</span>
        </label>
      ))}
    </div>
  )
}
