import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Banner } from '../components/Banner'
import { buttonClasses } from '../components/styles'
import type { SubjectToPick } from './api'
import { stepPath } from './semesters'

/**
 * Over the timetable: the faculty moved a class whose time the student had picked, so it is missing
 * until they pick one again. Nothing when there is none.
 */
export function TimeMoved({ subjects }: { subjects: SubjectToPick[] }) {
  const { t } = useTranslation()
  if (subjects.length === 0) return null
  return (
    <Banner
      tone="info"
      icon="warning"
      role="status"
      action={
        <Link to={stepPath('subjects', null)} className={buttonClasses('text', 'sm')}>
          {t('setup.prompt.pickTime')}
        </Link>
      }
    >
      {subjects.map(({ subjectId, name, shortName }) => (
        <span key={subjectId} className="block">
          {t('setup.prompt.timeMoved', { subject: shortName ?? name })}
        </span>
      ))}
    </Banner>
  )
}
