import { useTranslation } from 'react-i18next'
import { useCvAssignment } from '../api/useCampusVirtualActivities'
import { useRelativeDue } from '../i18n/due'
import { useDateTimeFormat, useMinute } from '../i18n/format'
import { dateTimeOptions } from './dates'
import type { PanelInfo } from './info'
import { eventWordOf } from './kinds'

/**
 * "Due in 7 days" in primary; once passed, the date it was due in error. An assignment with an
 * extension counts to the extension (the original due date stays in the When list).
 */
export function DueLine({ info }: { info: Extract<PanelInfo, { kind: 'cv' }> }) {
  const { t } = useTranslation()
  const now = useMinute()
  const relative = useRelativeDue()
  const format = useDateTimeFormat()
  const { detail } = useCvAssignment(info.course?.id ?? null, info.cmid, info.activity === 'assign')
  const timeline = Date.parse(info.deadline.dueAt)
  const extension = detail?.submission.extensionDueAt
    ? Date.parse(detail.submission.extensionDueAt)
    : null
  const extended = extension !== null && extension > timeline
  const dueAt = extended ? extension : timeline
  const word = eventWordOf(info.deadline.eventType)
  const past = dueAt < now
  return (
    <p className={`m-0 text-title-m tabular-nums ${past ? 'text-error' : 'text-primary'}`}>
      {extended
        ? past
          ? t('activity.extendedPast', { date: format.custom(dueAt, dateTimeOptions) })
          : t('activity.extendedFuture', { when: relative(dueAt, now) })
        : past
          ? t(`activity.past.${word}`, { date: format.custom(dueAt, dateTimeOptions) })
          : t(`activity.future.${word}`, { when: relative(dueAt, now) })}
    </p>
  )
}
