import { useTranslation } from 'react-i18next'
import type { CvStaffMember } from '../api/useCvCourses'

/** The Campus Virtual site a course link lives on (`https://cv.upt.ro`, or a test Moodle). */
export function siteOf(cvUrl: string): string {
  const at = cvUrl.indexOf('/course/')
  return at > 0 ? cvUrl.slice(0, at) : new URL(cvUrl).origin
}

/** "Lecture", "Your lab"…, from the student's timetable; "Teaching staff" without a match. */
export function useRoleText() {
  const { t } = useTranslation()
  return (person: CvStaffMember) =>
    person.roles.length === 0
      ? t('course.staff.staff')
      : person.roles.map((role) => t(`course.staff.${role}`)).join(', ')
}

/** Timetable-matched people first (lecture, then the student's lab…), then everyone else. */
export function sortedStaff(staff: CvStaffMember[]): CvStaffMember[] {
  const rank = (person: CvStaffMember) =>
    person.roles.length === 0
      ? 9
      : Math.min(
          ...person.roles.map((role) => ['lecture', 'lab', 'seminar', 'project'].indexOf(role)),
        )
  return [...staff].sort((a, b) => rank(a) - rank(b))
}
