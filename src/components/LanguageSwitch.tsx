import { useTranslation } from 'react-i18next'
import { isLanguage, languages, setLanguage } from '../i18n'
import { Segmented } from './Segmented'

/**
 * English or Română, remembered on this device. `short` shows the codes (EN, RO), for a header on
 * the phone; the full names stay what is read out.
 */
export function LanguageSwitch({
  short = false,
  className,
}: {
  short?: boolean
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const current = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : languages[0]
  return (
    <Segmented
      label={t('language.label')}
      value={current}
      onChange={setLanguage}
      small={short}
      className={className}
      options={languages.map((language) => ({
        value: language,
        lang: language,
        label: short ? (
          <>
            <span aria-hidden="true">{language.toUpperCase()}</span>
            <span className="sr-only">{t(`language.${language}`)}</span>
          </>
        ) : (
          t(`language.${language}`)
        ),
      }))}
    />
  )
}
