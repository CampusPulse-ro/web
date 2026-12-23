import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { deadlineRef } from '../activities/refs'
import type { Deadline } from '../api/client'
import { useDueLabel, useRelativeDue } from '../i18n/due'
import { Icon } from './Icon'

/**
 * One of the student's own deadlines: a checkbox that ticks it off, its title and course, and how
 * long is left. The rest of the row opens it (`onOpen`). Done ones are quieter and crossed out.
 * Put it in an `li` of a `List`.
 */
export function DeadlineRow({
  deadline,
  now,
  onToggle,
  onOpen,
  selected = false,
}: {
  deadline: Deadline
  now: number
  onToggle?: (done: boolean) => void
  /** With the row's element, which the panel or screen it opens grows out of. */
  onOpen: (from: HTMLElement) => void
  /** Shown in the detail pane beside the list. */
  selected?: boolean
}) {
  const { t } = useTranslation()
  const relative = useRelativeDue()
  const label = useDueLabel()
  const titleId = useId()
  const dueAt = Date.parse(deadline.dueAt)
  const late = !deadline.done && dueAt < now
  const supporting = [deadline.course, deadline.notes?.split('\n')[0]].filter(Boolean).join(' · ')

  return (
    <div
      className={`cp-item cp-item--three cp-item--due relative ${deadline.done ? 'cp-item--past' : ''} ${
        selected ? 'cp-item--selected' : ''
      }`}
      data-panel-origin={deadlineRef(deadline.id)}
    >
      <button
        type="button"
        className="cp-state absolute inset-0"
        style={{ borderRadius: 'inherit' }}
        aria-label={t('deadlines.openNamed', { title: deadline.title })}
        aria-current={selected ? 'true' : undefined}
        onClick={(event) => onOpen(event.currentTarget.parentElement ?? event.currentTarget)}
      />
      {onToggle ? (
        <label className="cp-state relative -my-2 -ml-2 grid size-10 flex-none place-items-center rounded-full text-on-surface-variant">
          <input
            type="checkbox"
            checked={deadline.done}
            onChange={(event) => onToggle(event.target.checked)}
            aria-labelledby={titleId}
            aria-describedby={`${titleId}-due`}
            className="cp-checkbox"
          />
        </label>
      ) : (
        <span className="cp-item-lead relative grid size-10 place-items-center rounded-full bg-surface-container-highest">
          <Icon name="checklist" size={20} />
        </span>
      )}
      <span className="cp-item-body pointer-events-none relative">
        <span
          id={titleId}
          className={`line-clamp-2 text-body-l ${
            deadline.done ? 'text-on-surface-variant line-through' : ''
          }`}
        >
          {deadline.title}
        </span>
        {supporting && (
          <span className="truncate text-body-m text-on-surface-variant">{supporting}</span>
        )}
      </span>
      <span id={`${titleId}-due`} className="cp-item-trail pointer-events-none relative">
        {!deadline.done && (
          <span className={`text-label-l font-bold tabular-nums ${late ? 'text-error' : ''}`}>
            {relative(dueAt, now)}
          </span>
        )}
        <span className="text-body-s text-on-surface-variant tabular-nums">
          {label(dueAt, now)}
        </span>
      </span>
    </div>
  )
}
