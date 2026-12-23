import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { SubjectAvatar } from '../components/Shape'
import { useLooks } from '../timetable/hooks'
import { shortOf } from '../timetable/model'
import { useClassLine, useCourseClasses } from './classes'

/**
 * The student's subjects while there are no courses from Campus Virtual to show: from their
 * timetable, each with when and where it meets next (within four weeks), the soonest first. A row
 * opens that day. Nothing without a timetable.
 */
export function TimetableSubjects() {
  const { t } = useTranslation()
  const classLine = useClassLine()
  const { coming, now } = useCourseClasses()
  const { lookOf } = useLooks()
  const next = coming.filter(
    ({ o }, index) => coming.findIndex((c) => c.o.subjectId === o.subjectId) === index,
  )
  if (next.length === 0) return null
  return (
    <section aria-labelledby="timetable-subjects" className="flex flex-col">
      <h2 id="timetable-subjects" className="cp-section-title">
        {t('courses.fromTimetable')}
      </h2>
      <ul className="cp-list">
        {next.map((c) => {
          const look = lookOf(shortOf(c.o))
          return (
            <li key={c.o.subjectId}>
              <Link to={`/today?day=${c.date}`} className="cp-item cp-state">
                <SubjectAvatar short={shortOf(c.o)} tone={look.tone} shape={look.shape} />
                <span className="cp-item-body">
                  <span className="text-body-l">{c.o.subject}</span>
                  <span className="text-body-m text-on-surface-variant">{classLine(c, now)}</span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
