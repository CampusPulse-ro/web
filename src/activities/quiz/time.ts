import i18next from 'i18next'
import { useTranslation } from 'react-i18next'

/** "8 min 41 s", "1 h 5 min": how long an attempt took. */
export function useDuration() {
  const { t } = useTranslation()
  return (ms: number) => {
    const seconds = Math.max(0, Math.round(ms / 1000))
    const h = Math.floor(seconds / 3600)
    const m = Math.floor((seconds % 3600) / 60)
    const s = seconds % 60
    if (h) return t('quiz.duration.hm', { h, m })
    if (m) return s ? t('quiz.duration.ms', { m, s }) : t('quiz.duration.m', { m })
    return t('quiz.duration.s', { s })
  }
}

/** The timer's "08:41" (or "1:08:41"); seconds always, as the timer counts them. */
export function clock(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  const two = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`
}

/** A grade or a mark in the app's language ("7.5", "7,5"). */
export function num(value: number): string {
  return value.toLocaleString(i18next.language, { maximumFractionDigits: 2 })
}
