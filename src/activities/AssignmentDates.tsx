import { useTranslation } from 'react-i18next'
import { useCvAssignment } from '../api/useCampusVirtualActivities'
import { useDateTimeFormat, useMinute } from '../i18n/format'
import { dateTimeOptions } from './dates'
import type { PanelInfo } from './info'
import { WhenRow } from './WhenRow'

type CvInfo = Extract<PanelInfo, { kind: 'cv' }>

/**
 * An assignment's rows in D's "When" list beyond the due date (the timeline carries only that):
 * when it opens, its cut-off and what that means now, and the student's extension.
 */
export function AssignmentDates({ info }: { info: CvInfo }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const now = useMinute()
  const { rules, detail } = useCvAssignment(info.course?.id ?? null, info.cmid)
  if (!rules) return null
  const date = (value: string) => format.custom(Date.parse(value), dateTimeOptions)
  const due = rules.dueAt ? Date.parse(rules.dueAt) : null
  const cutoff = rules.cutoffAt ? Date.parse(rules.cutoffAt) : null
  const extension = detail?.submission.extensionDueAt ?? null
  return (
    <>
      {rules.opensAt && Date.parse(rules.opensAt) > now && (
        <WhenRow icon="event" date={date(rules.opensAt)} meaning={t('assign.when.opens')} />
      )}
      {cutoff !== null && (
        <WhenRow
          icon="lock"
          date={date(rules.cutoffAt ?? '')}
          tone={cutoff < now || (due !== null && due < now) ? 'error' : undefined}
          meaning={
            cutoff < now
              ? t('assign.when.cutoffPassed')
              : due !== null && due < now
                ? t('assign.when.cutoffLate')
                : t('assign.when.cutoff')
          }
        />
      )}
      {extension && (
        <WhenRow
          icon="eventAvailable"
          date={date(extension)}
          tone="primary"
          meaning={t('assign.when.extension')}
        />
      )}
    </>
  )
}
