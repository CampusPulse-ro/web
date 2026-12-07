import { useTranslation } from 'react-i18next'
import { useDueLabel } from '../../i18n/due'

/** "Just now", "5 min ago", "2 h ago", then "Yesterday, 21:40", "Thu, 11:00", "Tue 1 Dec, 23:59". */
export function useRelativeAgo() {
  const { t } = useTranslation()
  const label = useDueLabel()
  return (at: number, now: number) => {
    const minutes = Math.round((now - at) / 60_000)
    // `now` moves once a minute, so something just posted can look a little in the future.
    if (minutes < 1) return t('forum.justNow')
    if (minutes < 60) return t('forum.minutesAgo', { count: minutes })
    if (minutes < 12 * 60) return t('forum.hoursAgo', { count: Math.round(minutes / 60) })
    return label(at, now)
  }
}
