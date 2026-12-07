import { useCallback, useMemo } from 'react'
import { useCvCourses } from '../api/useCampusVirtualActivities'
import { useAuth } from '../auth'
import type { ShapeName } from '../design/shapes'
import { lookKey, useLooks } from '../timetable/hooks'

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

/** The course id in a Campus Virtual course link (`…/course/view.php?id=123`). */
function courseIdOf(url: string | null | undefined): number | null {
  const match = url ? /[?&]id=(\d+)/.exec(url) : null
  return match ? Number(match[1]) : null
}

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
 * Looks up courses' looks through the app's one source (`useLooks`): a course finds its subject
 * among the subjects the student takes, by the subject's own Campus Virtual link (a course id),
 * else by its parsed code (`GET /me/campus-virtual/courses`, `S1-L-AC-CTIEN4-DSA` → `DSA`)
 * matching the subject's short name; it then looks exactly as that subject does on Week. Any
 * other course looks as its code hashes; a faculty or administration page is neutral.
 */
export function useCourseLooks() {
  const { user } = useAuth()
  const { lookOf, subjects } = useLooks()
  const courses = useCvCourses(user?.uptLinked ?? false)

  const { byCourse, byCode } = useMemo(() => {
    const byCourse = new Map<number, string>()
    const byCode = new Map<string, string>()
    for (const subject of subjects ?? []) {
      const id = courseIdOf(subject.campusVirtualUrl)
      if (id !== null) byCourse.set(id, subject.short)
      byCode.set(lookKey(subject.short), subject.short)
    }
    return { byCourse, byCode }
  }, [subjects])
  const { codes, faculty } = useMemo(() => {
    const list = courses.data ?? []
    return {
      codes: new Map(
        list.flatMap((course) =>
          course.code.code ? [[course.id, course.code.code] as const] : [],
        ),
      ),
      // Faculty and administration pages are no subject: a neutral mark, on every screen.
      faculty: new Set(list.filter((course) => !course.code.academic).map((course) => course.id)),
    }
  }, [courses.data])

  return useCallback(
    (course: CourseRef | null | undefined): CourseLook | null => {
      if (!course) return null
      const code = codes.get(course.id) ?? shortCodeOf(course)
      const subject = byCourse.get(course.id) ?? byCode.get(lookKey(code))
      if (subject)
        return { short: subject, name: course.fullName, ...lookOf(subject), subject: true }
      const look = lookOf(code || course.shortName)
      return {
        short: code,
        name: course.fullName,
        ...look,
        tone: faculty.has(course.id) ? null : look.tone,
      }
    },
    [byCourse, byCode, codes, faculty, lookOf],
  )
}
