import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Banner } from '../components/Banner'
import { Icon } from '../components/Icon'
import { ShapeBadge } from '../components/Shape'
import { buttonClasses } from '../components/styles'
import { useSemester, type StudentSettings } from './api'
import { useCampusNow, useTimetableText } from './hooks'
import { needOn, stepPath } from './semesters'

/**
 * Where the timetable would be when it can't be shown yet: no group chosen (a card that leads to
 * setup). Above it, when a semester still needs something of the student: its group, or its subjects and
 * lab times. `from` to `to`: the days on screen, which may be the coming semester's.
 */
export function SetupPrompt({
  settings,
  from,
  to,
}: {
  settings: StudentSettings
  from: string
  to: string
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const now = useCampusNow()
  const current = useSemester()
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
  const need = needOn(settings, current.data, { from, to, today: now.date })
  if (!need) return null
  const { what, coming, why } = need
  const semester = coming && { number: coming.number, date: text.dayMonth(coming.startsOn) }
  return (
    <Banner
      tone="info"
      role="status"
      action={
        <Link to={stepPath(what, coming)} className={buttonClasses('text', 'sm')}>
          {what === 'subjects'
            ? t('setup.prompt.chooseThem')
            : coming
              ? t('setup.prompt.pickAhead')
              : t('setup.prompt.pickAgain')}
        </Link>
      }
    >
      {semester
        ? what === 'group'
          ? t('setup.prompt.groupAhead', semester)
          : t('setup.prompt.subjectsAhead', semester)
        : what === 'group'
          ? t(`setup.prompt.${why ?? 'noLongerOffered'}`)
          : t('setup.prompt.subjects')}
    </Banner>
  )
}
