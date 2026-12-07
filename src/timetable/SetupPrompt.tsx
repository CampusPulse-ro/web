import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Banner } from '../components/Banner'
import { Icon } from '../components/Icon'
import { ShapeBadge } from '../components/Shape'
import { buttonClasses } from '../components/styles'
import type { StudentSettings } from './api'

/**
 * Where the timetable would be when it can't be shown yet: no group chosen (a card that leads to
 * setup), or a group that no longer applies (a banner saying why, with the way to pick again).
 */
export function SetupPrompt({ settings }: { settings: StudentSettings }) {
  const { t } = useTranslation()
  if (!settings.studyGroup) {
    return (
      <section
        aria-labelledby="setup-prompt"
        className="flex flex-col items-start gap-3 rounded-xl-inc bg-surface-container p-6"
      >
        <ShapeBadge shape="softBurst" size={56} fill="var(--color-primary-container)">
          <Icon name="groups" className="text-on-primary-container" />
        </ShapeBadge>
        <h2 id="setup-prompt" className="m-0 mt-1 text-title-l">
          {t('setup.prompt.title')}
        </h2>
        <p className="m-0 text-body-m text-on-surface-variant">{t('setup.prompt.body')}</p>
        <Link to="/setup" className={`${buttonClasses('filled')} mt-2`}>
          <Icon name="arrowForward" size={18} />
          {t('setup.prompt.action')}
        </Link>
      </section>
    )
  }
  if (!settings.fromAnotherSemester && !settings.noLongerOffered) return null
  return (
    <Banner
      tone="info"
      role="status"
      action={
        <Link to="/setup" className={buttonClasses('text', 'sm')}>
          {t('setup.prompt.pickAgain')}
        </Link>
      }
    >
      {settings.fromAnotherSemester
        ? t('setup.prompt.fromAnotherSemester')
        : t('setup.prompt.noLongerOffered')}
    </Banner>
  )
}
