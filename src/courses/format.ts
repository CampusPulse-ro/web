import { useTranslation } from 'react-i18next'
import type { CvCourseCode, CvGradeValue, CvPart } from '../api/useCvCourses'
import { isLanguage } from '../i18n'

const locales = { en: 'en-GB', ro: 'ro-RO' } as const

/** The parts in the order a course page shows them (the API's order). */
export const PART_ORDER: CvPart[] = ['info', 'course', 'lab', 'seminar', 'project', 'exam', 'other']

/** An academic year as people write it: `2026-2027` → "2026–2027". */
export const academicYear = (value: string) => value.replace('-', '–')

/**
 * A course's code in words, no middle dots: "DSA, year 4, semester 1, elective". Without a year or
 * semester those parts are left out; without a code, the short name Campus Virtual gives.
 */
export function useCourseMeta() {
  const { t } = useTranslation()
  return (code: CvCourseCode, shortName: string) =>
    [
      code.code ?? shortName,
      code.year !== null ? t('course.meta.year', { year: code.year }) : null,
      code.semester === 12
        ? t('course.meta.wholeYear')
        : code.semester !== null
          ? t('course.meta.semester', { semester: code.semester })
          : null,
      code.elective ? t('course.meta.elective') : null,
    ]
      .filter(Boolean)
      .join(', ')
}

/**
 * Grades as numbers in the app's language, from Campus Virtual's raw values (never its formatted
 * strings): "8.50 / 10" ("8,50 / 10" in Romanian), "85 %". A grade that isn't in numbers (a
 * scale's item such as "Admis", a letter) is Moodle's own word for it, with no percentage: a
 * scale's numbers are only its items' positions.
 */
export function useGradeFormat() {
  const { i18n } = useTranslation()
  const locale = locales[isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : 'en']
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
      value,
    )
  const whole = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value)
  return {
    /** "8.50 / 10" or "Admis", or null when not graded. */
    grade: (value: CvGradeValue) =>
      value.text || (value.grade === null ? null : `${number(value.grade)} / ${whole(value.max)}`),
    /** "85 %", or null (also for a grade in words). */
    percent: (value: CvGradeValue) =>
      value.percentage === null || value.text
        ? null
        : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value.percentage)} %`,
  }
}
