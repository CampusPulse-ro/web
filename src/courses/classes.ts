import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { CourseRef } from '../activities/courseLook'
import { useMyTimetable, useSettings } from '../timetable/api'
import { addDays, hhmm } from '../timetable/dates'
import { lookKey, useCampusNow, useTimetableText } from '../timetable/hooks'
import { phaseOf, shortOf, toClasses, type Cls, type Now } from '../timetable/model'

/** How far ahead "next class" looks: four weeks covers a break. */
const AHEAD_DAYS = 27

/** The course id in a Campus Virtual course link (`…/course/view.php?id=123`). */
function courseIdOf(url: string | null | undefined): number | null {
  const match = url ? /[?&]id=(\d+)/.exec(url) : null
  return match ? Number(match[1]) : null
}

/** A class is a course's when its subject links to that Campus Virtual course; without a link,
 * when its short name is the course's parsed code, whatever the case and the punctuation. */
export function isOfCourse({ o }: Pick<Cls, 'o'>, course: CourseRef, code: string | null) {
  const id = courseIdOf(o.campusVirtualUrl)
  if (id !== null) return id === course.id
  return code !== null && lookKey(shortOf(o)) === lookKey(code)
}

/**
 * The student's coming classes of a course, from their timetable (today and the next four weeks),
 * going on now first. Without a timetable (no group set), none.
 */
export function useCourseClasses() {
  const settings = useSettings()
  const now = useCampusNow()
  const enabled = Boolean(settings.data?.studyGroup)
  const timetable = useMyTimetable(now.date, addDays(now.date, AHEAD_DAYS), { enabled })
  const classes = useMemo(() => toClasses(timetable.data?.occurrences ?? []), [timetable.data])
  const coming = useMemo(() => classes.filter((c) => phaseOf(c, now) !== 'past'), [classes, now])
  const of = useCallback(
    (course: CourseRef, code: string | null): Cls[] =>
      coming.filter((c) => isOfCourse(c, course, code)),
    [coming],
  )
  return { of, now, hasTimetable: enabled }
}

/** "Today 16:00, lab in B515" (or "Now, lab in B515, until 18:00"): a class in one line. */
export function useClassLine() {
  const { t } = useTranslation()
  const text = useTimetableText()
  return (c: Cls, now: Now) => {
    if (phaseOf(c, now) === 'now')
      return t(c.o.room ? 'courses.classNow' : 'courses.classNowNoRoom', {
        kind: text.kinds(c.o.kinds).toLocaleLowerCase(),
        room: c.o.room ?? '',
        end: hhmm(c.end),
      })
    const day = text.relativeDay(c.date, now.date)
    return t(c.o.room ? 'courses.classLine' : 'courses.classLineNoRoom', {
      day: day.charAt(0).toLocaleUpperCase() + day.slice(1),
      time: hhmm(c.start),
      kind: text.kinds(c.o.kinds).toLocaleLowerCase(),
      room: c.o.room ?? '',
    })
  }
}
