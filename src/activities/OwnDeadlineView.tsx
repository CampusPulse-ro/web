import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Deadline } from '../api/client'
import { useSetDeadlineDone } from '../api/useDeadlines'
import { useWaitMessage } from '../auth/codeFlow'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { useSnackbar } from '../components/snackbarContext'
import { DeadlineSheet, DeleteDeadline, type Editing } from '../deadlines/DeadlineSheet'
import { haptic } from '../design/haptics'
import { useRelativeDue } from '../i18n/due'
import { useDateTimeFormat, useMinute } from '../i18n/format'
import type { Frame } from './ActivityView'
import { CourseAvatar } from './CourseAvatar'
import { dateTimeOptions } from './dates'
import { WhenRow } from './WhenRow'

/**
 * One of the student's own deadlines in the activity view's frames: its notes, ticking it off,
 * changing or deleting it (D's `ManualActions`). It lives on the CampusPulse account only.
 */
export function OwnDeadlineView({
  deadline,
  frame,
  titleId,
  onDeleted,
}: {
  deadline: Deadline
  frame: Frame
  titleId?: string
  onDeleted?: () => void
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const relative = useRelativeDue()
  const now = useMinute()
  const snack = useSnackbar()
  const waitMessage = useWaitMessage()
  const [editing, setEditing] = useState<Editing>(null)
  const [deleting, setDeleting] = useState<Deadline | null>(null)
  const setDone = useSetDeadlineDone((error) =>
    snack(waitMessage(error) ?? t('deadlines.doneFailed')),
  )
  const dueAt = Date.parse(deadline.dueAt)
  const past = dueAt < now
  const toggle = () => {
    const done = !deadline.done
    setDone.mutate({ id: deadline.id, done })
    if (done) haptic('success')
    snack(done ? t('deadlines.markedDone', { title: deadline.title }) : t('ownDeadline.backOn'))
  }

  const dueLine = (
    <p
      className={`m-0 text-title-m tabular-nums ${
        deadline.done ? 'text-on-surface-variant' : past ? 'text-error' : 'text-primary'
      }`}
    >
      {deadline.done
        ? t('ownDeadline.done')
        : past
          ? t('activity.past.due', { date: format.custom(dueAt, dateTimeOptions) })
          : t('activity.future.due', { when: relative(dueAt, now) })}
    </p>
  )

  return (
    <div className="flex flex-col gap-4">
      {frame !== 'panel' ? (
        <div className="flex flex-col gap-1">
          <div className="mb-2 flex items-center gap-3">
            <CourseAvatar look={null} size={52} />
            <div className="min-w-0">
              <p className="m-0 truncate text-body-m text-on-surface-variant">
                {deadline.course ?? t('activity.noCourse')}
              </p>
              <p className="m-0 flex items-center gap-1 text-label-m text-on-surface-variant">
                <Icon name="checklist" size={14} />
                {t('activity.kind.own')}
              </p>
            </div>
          </div>
          <h2
            id={titleId}
            tabIndex={titleId ? -1 : undefined}
            className="m-0 text-headline-s outline-none"
          >
            {deadline.title}
          </h2>
          {dueLine}
        </div>
      ) : (
        dueLine
      )}

      <div className="@container">
        <div className="grid gap-6 @min-[720px]:grid-cols-[minmax(0,1fr)_280px] @min-[720px]:gap-10">
          <div className="flex min-w-0 flex-col gap-3 rounded-xl bg-surface-container p-4">
            {deadline.notes && (
              <p className="m-0 text-body-l whitespace-pre-line">{deadline.notes}</p>
            )}
            <p className="m-0 text-body-s text-on-surface-variant">{t('ownDeadline.private')}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant={deadline.done ? 'tonal' : 'filled'}
                icon={deadline.done ? 'refresh' : 'taskAlt'}
                onClick={toggle}
              >
                {deadline.done ? t('ownDeadline.notDone') : t('ownDeadline.markDone')}
              </Button>
              <Button
                variant="text"
                icon="edit"
                onClick={() => setEditing({ mode: 'edit', deadline })}
              >
                {t('ownDeadline.edit')}
              </Button>
              <Button variant="text-danger" icon="delete" onClick={() => setDeleting(deadline)}>
                {t('deadlines.delete.confirm')}
              </Button>
            </div>
          </div>
          <section aria-labelledby={`when-${deadline.id}`} className="flex min-w-0 flex-col">
            <h3 id={`when-${deadline.id}`} className="cp-section-title mt-0">
              {t('activity.when')}
            </h3>
            <ul className="cp-list">
              <WhenRow
                icon="schedule"
                date={format.custom(dueAt, dateTimeOptions)}
                meaning={t('activity.event.due')}
                tone={past && !deadline.done ? 'error' : undefined}
              />
            </ul>
          </section>
        </div>
      </div>

      <DeadlineSheet
        editing={editing}
        onClose={() => setEditing(null)}
        onDeleted={() => onDeleted?.()}
      />
      <DeleteDeadline
        deadline={deleting}
        onCancel={() => setDeleting(null)}
        onDeleted={() => {
          setDeleting(null)
          onDeleted?.()
        }}
      />
    </div>
  )
}
