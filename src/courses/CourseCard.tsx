import { AnimatePresence, m } from 'motion/react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CourseAvatar } from '../activities/CourseAvatar'
import type { CourseLook } from '../activities/courseLook'
import { KIND_ICON, kindOf } from '../activities/kinds'
import type { CvCourseSummary } from '../api/useCvCourses'
import { Icon } from '../components/Icon'
import { LinearProgress } from '../components/LinearProgress'
import { rememberOrigin } from '../components/origin'
import { springs } from '../design/motion'
import { useDateTimeFormat, useMinute } from '../i18n/format'
import type { Cls } from '../timetable/model'
import { coursePath } from './model'
import { useOpenSignupCount } from './signupState'
import type { CvDue } from './due'

/** What a course's card or row says, worked out once by the list. */
export interface CourseFacts {
  course: CvCourseSummary
  look: CourseLook | null
  /** Its next class from the timetable, if it has one there. */
  next: Cls | null
  nextLine: string | null
  /** Whether the course has classes in the student's timetable at all (loaded). */
  inTimetable: boolean
  due: CvDue | null
  dueLine: { text: string; late: boolean } | null
}

/** At most two quiet chips (the newest news first): Elective, N due, ● N new. */
function useChips(course: CvCourseSummary) {
  const { t } = useTranslation()
  const signups = useOpenSignupCount(course.id)
  const chips: { key: string; node: ReactNode }[] = []
  // A sign-up open now is the most pressing: it can fill up.
  if (signups > 0)
    chips.push({
      key: 'signups',
      node: (
        <span className="flex items-center gap-2.5 text-label-m text-live">
          <span className="cp-live-dot" aria-hidden="true" />
          {t('courses.card.signups', { count: signups })}
        </span>
      ),
    })
  if (course.newCount > 0)
    chips.push({
      key: 'new',
      node: (
        <span className="flex items-center gap-1 text-label-m text-primary">
          <span className="size-2 rounded-full bg-primary" />
          {t('courses.card.new', { count: course.newCount })}
        </span>
      ),
    })
  if (course.dueCount > 0)
    chips.push({
      key: 'due',
      node: (
        <span className="cp-chip cp-chip--small tabular-nums">
          {t('courses.card.due', { count: course.dueCount })}
        </span>
      ),
    })
  if (course.code.elective)
    chips.push({
      key: 'elective',
      node: <span className="cp-chip cp-chip--small">{t('courses.card.elective')}</span>,
    })
  // Shown in reading order: Elective, then due, then sign-ups, then new.
  const order = ['elective', 'due', 'signups', 'new']
  return chips.slice(0, 2).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
}

/**
 * "5 of 7 handed in" (`courses-ux/01` item 6): assignments handed in and quizzes attempted, from
 * the API's count (`counts`, refreshed by its poller); "done" when the course has only quizzes.
 * Left out under 2 such activities, or before the API has counted the course.
 */
function useProgress(course: CvCourseSummary) {
  const { t } = useTranslation()
  const counts = course.counts
  if (!counts) return null
  const total = (counts.assignments ?? 0) + (counts.quizzes ?? 0)
  if (total < 2) return null
  const done = Math.min(total, (counts.handedIn ?? 0) + (counts.attempted ?? 0))
  const key = counts.assignments ? 'courses.card.handedIn' : 'courses.card.done'
  return { done, total, text: t(key, { done, total }) }
}

/** The essentials in reading order, the card's (or row's) accessible name. */
function useLabel({ course, nextLine, inTimetable, dueLine }: CourseFacts) {
  const { t } = useTranslation()
  const progress = useProgress(course)
  const signups = useOpenSignupCount(course.id)
  return [
    course.fullName,
    course.code.elective ? t('courses.card.elective') : null,
    signups > 0 ? t('courses.card.signups', { count: signups }) : null,
    course.newCount > 0 ? t('courses.card.new', { count: course.newCount }) : null,
    course.dueCount > 0 ? t('courses.card.due', { count: course.dueCount }) : null,
    nextLine
      ? t('courses.card.nextClass', { line: nextLine })
      : inTimetable
        ? null
        : t('courses.card.notInTimetable'),
    dueLine?.text,
    progress?.text,
  ]
    .filter(Boolean)
    .join(', ')
}

function NextClass({ facts }: { facts: CourseFacts }) {
  const { t } = useTranslation()
  if (!facts.nextLine && facts.inTimetable) return null
  return (
    <span className="flex min-w-0 items-start gap-2 text-body-m">
      <Icon name="schedule" size={18} className="mt-0.5 flex-none text-on-surface-variant" />
      <span className={`line-clamp-2 ${facts.nextLine ? '' : 'text-on-surface-variant'}`}>
        {facts.nextLine ?? t('courses.card.notInTimetable')}
      </span>
    </span>
  )
}

function NextDue({ facts }: { facts: CourseFacts }) {
  if (!facts.due || !facts.dueLine) return null
  return (
    <span
      className={`flex min-w-0 items-start gap-2 text-body-m ${
        facts.dueLine.late ? 'text-error' : ''
      }`}
    >
      <Icon
        name={KIND_ICON[kindOf(facts.due.deadline.module)]}
        size={18}
        className={`mt-0.5 flex-none ${facts.dueLine.late ? '' : 'text-on-surface-variant'}`}
      />
      <span className="line-clamp-2">{facts.dueLine.text}</span>
    </span>
  )
}

/**
 * A course of this semester as a card (D's card): its subject's shape, at most two chips, its
 * name and staff, the next class from the timetable and the next thing due. The whole card is one
 * link to the course's page, which grows out of it.
 */
export function CourseCard({ facts }: { facts: CourseFacts }) {
  const chips = useChips(facts.course)
  const label = useLabel(facts)
  const progress = useProgress(facts.course)
  const staffLine = useStaffLine()
  const { course } = facts
  return (
    <Link
      to={coursePath(course.id)}
      data-origin-key={`course:${course.id}`}
      aria-label={label}
      onClick={(event) => rememberOrigin(event.currentTarget, course.fullName)}
      className="cp-state flex h-full flex-col gap-4 rounded-xl bg-surface-container p-5"
    >
      <span className="flex items-start justify-between gap-3" aria-hidden="true">
        <CourseAvatar look={facts.look} size={56} />
        <span className="flex flex-wrap items-center justify-end gap-2">
          <AnimatePresence initial={false}>
            {chips.map((chip) => (
              <m.span
                key={chip.key}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={springs.effectsDefault}
              >
                {chip.node}
              </m.span>
            ))}
          </AnimatePresence>
        </span>
      </span>
      <span aria-hidden="true">
        <span className="line-clamp-2 text-title-l">{course.fullName}</span>
        <span className="mt-1 block truncate text-body-m text-on-surface-variant">
          {staffLine(course.staff)}
        </span>
      </span>
      <span className="mt-auto flex flex-col gap-1.5" aria-hidden="true">
        <NextClass facts={facts} />
        <NextDue facts={facts} />
        {progress && (
          <span className="mt-1 flex items-center gap-3">
            <span className="min-w-0 flex-1">
              <LinearProgress value={progress.done / progress.total} label={progress.text} />
            </span>
            <span className="flex-none text-body-s text-on-surface-variant tabular-nums">
              {progress.text}
            </span>
          </span>
        )}
      </span>
    </Link>
  )
}

/** "A. Popescu, M. Ionescu and 2 more": the first two names, then how many more. */
function useStaffLine() {
  const { t } = useTranslation()
  return (staff: string[]): string => {
    if (staff.length === 0) return t('courses.card.noStaff')
    if (staff.length <= 2) return staff.join(', ')
    return t('courses.card.staffMore', {
      names: staff.slice(0, 2).join(', '),
      count: staff.length - 2,
    })
  }
}

/**
 * The same course as a three-line row (the phone, or a narrow page area): avatar, name, the next
 * class, sign-ups open, the next thing due, and one chip.
 */
export function CourseRow({ facts }: { facts: CourseFacts }) {
  const { t } = useTranslation()
  const chips = useChips(facts.course)
  const label = useLabel(facts)
  const progress = useProgress(facts.course)
  // One chip on a row (an open sign-up gets a line of its own: a chip that long squeezes the name).
  const shown = chips.filter((item) => item.key !== 'signups')
  const chip = shown.find((item) => item.key !== 'elective') ?? shown[0]
  const signups = useOpenSignupCount(facts.course.id)
  return (
    <li>
      <Link
        to={coursePath(facts.course.id)}
        data-origin-key={`course:${facts.course.id}`}
        aria-label={label}
        onClick={(event) => rememberOrigin(event.currentTarget, facts.course.fullName)}
        className="cp-item cp-item--three cp-state items-start py-3"
      >
        <span className="cp-item-lead pt-0.5" aria-hidden="true">
          <CourseAvatar look={facts.look} />
        </span>
        <span className="cp-item-body gap-0.5" aria-hidden="true">
          {/* The chip shares only the name's line: the lines under it have the row's whole width. */}
          <span className="flex items-start justify-between gap-2">
            <span className="line-clamp-2 text-body-l">{facts.course.fullName}</span>
            {chip && <span className="flex-none">{chip.node}</span>}
          </span>
          <NextClass facts={facts} />
          {signups > 0 && (
            <span className="flex items-center gap-2 text-body-m text-live">
              {/* As wide as the icons of the lines around it. */}
              <span className="grid w-4.5 flex-none place-items-center" aria-hidden="true">
                <span className="cp-live-dot" />
              </span>
              {t('courses.card.signups', { count: signups })}
            </span>
          )}
          <NextDue facts={facts} />
          {/* No room for the bar on a row: the words, only when nothing is due. */}
          {progress && !facts.dueLine && (
            <span className="text-body-m text-on-surface-variant tabular-nums">
              {progress.text}
            </span>
          )}
        </span>
      </Link>
    </li>
  )
}

/**
 * A course that isn't on now (the other semester of the student's year): a quiet row with its
 * start date, and on the first row the honest note that what's there may be last year's.
 */
export function QuietRow({
  course,
  look,
  note,
  showStart,
}: {
  course: CvCourseSummary
  look: CourseLook | null
  note: boolean
  showStart: boolean
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const now = useMinute()
  const start =
    showStart && course.startDate && Date.parse(course.startDate) > now
      ? t('courses.row.startsOn', {
          date: format.custom(Date.parse(course.startDate), { day: 'numeric', month: 'long' }),
        })
      : null
  return (
    <li>
      <Link
        to={coursePath(course.id)}
        data-origin-key={`course:${course.id}`}
        onClick={(event) => rememberOrigin(event.currentTarget, course.fullName)}
        className={`cp-item cp-item--past cp-state ${note ? 'cp-item--three' : ''}`}
      >
        <span className="cp-item-lead">
          <CourseAvatar look={look} />
        </span>
        <span className="cp-item-body">
          <span className="line-clamp-2 text-body-l">{course.fullName}</span>
          {note && (
            <span className="text-body-m text-on-surface-variant">
              {t('courses.row.lastYearMaterial')}
            </span>
          )}
        </span>
        {start && (
          <span className="cp-item-trail text-body-s text-on-surface-variant">{start}</span>
        )}
      </Link>
    </li>
  )
}

/** A faculty or administration course: what's of use inside, else "Faculty page". */
export function FacultyRow({ course, look }: { course: CvCourseSummary; look: CourseLook | null }) {
  const { t } = useTranslation()
  const signups = useOpenSignupCount(course.id)
  const supporting =
    signups > 0
      ? t('courses.card.signups', { count: signups })
      : course.newCount > 0
        ? t('courses.card.new', { count: course.newCount })
        : course.dueCount > 0
          ? t('courses.card.due', { count: course.dueCount })
          : t('courses.row.facultyPage')
  return (
    <li>
      <Link
        to={coursePath(course.id)}
        data-origin-key={`course:${course.id}`}
        onClick={(event) => rememberOrigin(event.currentTarget, course.fullName)}
        className="cp-item cp-item--three cp-state"
      >
        <span className="cp-item-lead">
          <CourseAvatar look={look} />
        </span>
        <span className="cp-item-body">
          <span className="line-clamp-2 text-body-l">{course.fullName}</span>
          <span className="text-body-m text-on-surface-variant">{supporting}</span>
        </span>
        <span className="cp-item-trail text-on-surface-variant">
          <Icon name="chevronRight" />
        </span>
      </Link>
    </li>
  )
}
