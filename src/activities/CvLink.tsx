import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import { buttonClasses, type ButtonVariant } from '../components/styles'
import { VisuallyHidden } from '../components/VisuallyHidden'
import { webAddress } from '../addresses'

/** "Open on Campus Virtual": the activity's own page there, in a new tab (note 7). */
export function CvLink({
  href,
  variant = 'text',
  className,
}: {
  href: string
  variant?: ButtonVariant
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <a
      href={webAddress(href)}
      target="_blank"
      rel="noopener noreferrer"
      className={`${buttonClasses(variant)} no-underline ${className ?? ''}`}
    >
      <Icon name="openInNew" size={18} />
      {t('activity.openOnCv')}
      <VisuallyHidden>{t('activity.newTab')}</VisuallyHidden>
    </a>
  )
}
