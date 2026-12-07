import { useCallback, useMemo } from 'react'
import { useCvCourses } from '../api/useCampusVirtualActivities'
import { useAuth } from '../auth'
import type { ShapeName } from '../design/shapes'
import { useMySubjects } from '../timetable/api'
import { useSubjectLooks } from '../timetable/hooks'
import { stableLook, type Cls } from '../timetable/model'

/** A Campus Virtual course as the API names it. */
export interface CourseRef {
  id: number
  shortName: string
  fullName: string
}

/**
 * How a course is drawn: its timetable subject's code, colour and shape when the student takes
 * that subject, so a subject looks the same on Week, Deadlines and Courses; otherwise its own
 * code with a colour and shape that a hash of the code picks, the same every time. `tone` is null
 * only for a course nothing can be read from.
 */
export interface CourseLook {
  short: string
  name: string
  tone: number | null
  shape: ShapeName
  /** It is a subject the student takes (their timetable has it). */
  subject?: boolean
}

const noClasses: Cls[] = []

/** The course id in a Campus Virtual course link (`…/course/view.php?id=123`). */
function courseIdOf(url: string | null | undefined): number | null {
  const match = url ? /[?&]id=(\d+)/.exec(url) : null
  return match ? Number(match[1]) : null
}

/** Codes compared as letters and digits only, upper case (`Vvhs` = `VVHS`). */
const normal = (code: string) => code.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '')

/** A short code for a course the API gave no code for. */
export function shortCodeOf(course: CourseRef): string {
  const last = course.shortName.split('-').pop() ?? ''
  if (/^[A-Z][A-Z0-9]{1,5}$/.test(last)) return last
  const initials = course.fullName
    .split(/\s+/)
    .filter((word) => word.length > 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')
  return initials.slice(0, 4) || course.shortName.slice(0, 4)
}

/**
 * Looks up courses' looks. A course finds its subject by the subject's own Campus Virtual link (a
 * course id), else by its parsed code (`GET /me/campus-virtual/courses`, `S1-L-AC-CTIEN4-DSA` →
 * `DSA`) matching the short name of a subject the student takes.
 */
export function useCourseLooks() {
  const { user } = useAuth()
  const looks = useSubjectLooks(noClasses)
  const mine = useMySubjects()
  const courses = useCvCourses(user?.uptLinked ?? false)

  const { byCourse, byCode } = useMemo(() => {
    const byCourse = new Map<number, string>()
    const byCode = new Map<string, string>()
    for (const subject of mine.data ?? []) {
      const short = subject.shortName ?? subject.name
      const id = courseIdOf(subject.campusVirtualUrl)
      if (id !== null) byCourse.set(id, short)
      if (subject.shortName) byCode.set(normal(subject.shortName), short)
    }
    return { byCourse, byCode }
  }, [mine.data])
  const codes = useMemo(
    () =>
      new Map(
        (courses.data ?? []).flatMap((course) =>
          course.code.code ? [[course.id, course.code.code] as const] : [],
        ),
      ),
    [courses.data],
  )

  return useCallback(
    (course: CourseRef | null | undefined): CourseLook | null => {
      if (!course) return null
      const code = codes.get(course.id) ?? shortCodeOf(course)
      const subject = byCourse.get(course.id) ?? byCode.get(normal(code))
      const look = subject ? looks.get(subject) : undefined
      if (subject && look) return { short: subject, name: course.fullName, ...look, subject: true }
      return { short: code, name: course.fullName, ...stableLook(normal(code) || course.shortName) }
    },
    [byCourse, byCode, codes, looks],
  )
}
