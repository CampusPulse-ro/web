import { useTranslation } from 'react-i18next'
import { isLanguage } from './index'

const locales = { en: 'en-GB', ro: 'ro-RO' } as const

/** "340 KB", "1.4 MB" ("1,4 MB" in Romanian): file sizes in the UI language, in powers of 1024. */
export function useBytes() {
  const { i18n } = useTranslation()
  const locale = locales[isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : 'en']
  return (bytes: number) => {
    const units = ['B', 'KB', 'MB', 'GB'] as const
    let value = Math.max(0, bytes)
    let unit = 0
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024
      unit++
    }
    const digits = unit === 0 || value >= 10 ? 0 : 1
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value)
    return `${number} ${units[unit]}`
  }
}
