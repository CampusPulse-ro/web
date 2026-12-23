import { useTranslation } from 'react-i18next'
import { campusDate, daysBetween, useDateTimeFormat } from './format'

/** "in 3 h", "in 2 days", "15 h overdue": how long until (or since) it was due. */
export function useRelativeDue() {
  const { t } = useTranslation()
  return (dueAt: number, now: number) => {
    const minutes = Math.round((dueAt - now) / 60_000)
    const abs = Math.abs(minutes)
    const late = minutes < 0
    if (abs < 60) return t(late ? 'due.minutesLate' : 'due.inMinutes', { count: Math.max(abs, 1) })
    if (abs < 48 * 60)
      return t(late ? 'due.hoursLate' : 'due.inHours', { count: Math.round(abs / 60) })
    return t(late ? 'due.daysLate' : 'due.inDays', { count: Math.round(abs / 1440) })
  }
}

/** "Today, 18:00", "Thu, 11:00" within a week, else "Tue 1 Dec, 23:59" (with the year if not this one). */
export function useDueLabel() {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  // `dated`: always with its date, never a bare weekday (a row with no "in 3 days" above it).
  // `inside`: in the middle of a sentence ("open until tomorrow, 18:00").
  return (dueAt: number, now: number, { dated = false, inside = false } = {}) => {
    const days = daysBetween(campusDate(now), campusDate(dueAt))
    const time = format.time(dueAt)
    const near = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday' : null
    if (near) {
      const label = t(`due.${near}`, { time })
      return inside ? label.charAt(0).toLocaleLowerCase() + label.slice(1) : label
    }
    const sameYear = campusDate(dueAt).slice(0, 4) === campusDate(now).slice(0, 4)
    const day =
      Math.abs(days) < 7 && !dated
        ? format.custom(dueAt, { weekday: 'short' })
        : format.custom(dueAt, {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            ...(sameYear ? {} : { year: 'numeric' }),
          })
    return t('due.on', { day, time })
  }
}
