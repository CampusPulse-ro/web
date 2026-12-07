import { useCallback, useMemo } from 'react'
import type { ShapeName } from '../design/shapes'
import { useMySubjects } from '../timetable/api'
import { useSubjectLooks } from '../timetable/hooks'
import type { Cls } from '../timetable/model'

/** A Campus Virtual course as the API names it. */
export interface CourseRef {
  id: number
  shortName: string
  fullName: string
}

/**
 * How a course is drawn: its subject's code, colour and shape from the timetable when the
 * student has that subject (so a deadline looks like its classes in Week), else a neutral mark
 * with a code read from the course's short name (`S1-L-AC-CTIEN4-DSA` → `DSA`).
 */
export interface CourseLook {
  short: string
  name: string
  /** The subject's colour set, or null for a course outside the timetable (neutral). */
  tone: number | null
  shape: ShapeName
}

const noClasses: Cls[] = []

/** The course id in a Campus Virtual course link (`…/course/view.php?id=123`). */
function courseIdOf(url: string | null | undefined): number | null {
  const match = url ? /[?&]id=(\d+)/.exec(url) : null
  return match ? Number(match[1]) : null
}

/** A short code for a course the timetable doesn't know. */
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

/** Looks up courses' looks; the function is stable while the timetable data stays the same. */
export function useCourseLooks() {
  const looks = useSubjectLooks(noClasses)
  const mine = useMySubjects()
  const byCourse = useMemo(() => {
    const map = new Map<number, string>()
    for (const subject of mine.data ?? []) {
      const id = courseIdOf(subject.campusVirtualUrl)
      if (id !== null) map.set(id, subject.shortName ?? subject.name)
    }
    return map
  }, [mine.data])

  return useCallback(
    (course: CourseRef | null | undefined): CourseLook | null => {
      if (!course) return null
      const short = byCourse.get(course.id)
      const look = short ? looks.get(short) : undefined
      if (short && look) return { short, name: course.fullName, ...look }
      return { short: shortCodeOf(course), name: course.fullName, tone: null, shape: 'circle' }
    },
    [byCourse, looks],
  )
}
