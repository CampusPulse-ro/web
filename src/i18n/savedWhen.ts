import { campusDate, useDateTimeFormat, useMinute } from './format'

/** When saved data was saved, for "showing what was saved at …": the time today, else the day too. */
export function useSavedWhen() {
  const format = useDateTimeFormat()
  const now = useMinute()
  return (savedAt: number) =>
    campusDate(savedAt) === campusDate(now)
      ? format.time(savedAt)
      : format.custom(savedAt, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
}
