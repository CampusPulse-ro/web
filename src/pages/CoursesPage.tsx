import { m } from 'motion/react'
import { useCallback, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CourseAvatar } from '../activities/CourseAvatar'
import { useCourseLooks } from '../activities/courseLook'
import { useShrinkBack } from '../components/shrinkBack'
import { CvNotice } from '../activities/CvNotice'
import { cvProblemOf } from '../api/useCampusVirtualActivities'
import {
  useCvCourseList,
  useCvHistory,
  type CvCourseGroup,
  type CvCourseSummary,
} from '../api/useCvCourses'
import { useAuth } from '../auth'
import { AccountButton } from '../components/AccountButton'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/Icon'
import { List } from '../components/List'
import { rememberOrigin } from '../components/origin'
import { Reveal } from '../components/Reveal'
import { SavedDataNotice } from '../components/SavedDataNotice'
import { Skeleton } from '../components/Skeleton'
import { TopAppBar } from '../components/TopAppBar'
import { useWindowClass } from '../design/media'
import { springs } from '../design/motion'
import { useDateTimeFormat, useMinute } from '../i18n/format'
import { useClassLine, useCourseClasses } from '../courses/classes'
import {
  CourseCard,
  CourseRow,
  FacultyRow,
  QuietRow,
  type CourseFacts,
} from '../courses/CourseCard'
import { coursePath } from '../courses/model'
import { AnnouncementsChip } from '../courses/Announcements'
import { CourseSearch } from '../courses/CourseSearch'
import { SignupsStrip } from '../courses/Signups'
import { useCourseDue, useDueLine } from '../courses/due'
import { academicYear } from '../courses/format'
import { usePageArea } from '../workspace/context'

/** A group's heading ("Year 4"), above its section titles ("This semester"). */
const GROUP_TITLE = 'm-0 px-1 pt-8 pb-1 text-title-l font-normal'

/** Below this page-area width the cards turn into rows (panels docked, a narrow window). */
const CARDS_MIN = 640
/** Faculty courses shown before "Show all". */
const FACULTY_FIRST = 3

/**
 * The student's Campus Virtual courses (`courses-ux/01`): grouped by the API the way a student
 * thinks of them (this semester's as cards, the other semester's as quiet rows, other years,
 * faculty and administration, past years CampusPulse kept), with search over everything. A card
 * says what the course wants next: its next class from the timetable and the next thing due.
 */
export function CoursesPage() {
  const { t } = useTranslation()
  const { compact } = useWindowClass()
  const page = usePageArea()
  const { user } = useAuth()
  const linked = user?.uptLinked ?? false
  const list = useCvCourseList(linked)
  const problem = linked ? cvProblemOf(list.error) : 'notLinked'
  // Without a connection nothing saved from it shows (as on Deadlines).
  const usable = linked && problem !== 'notConnected'
  const data = usable ? list.data : undefined
  const [searching, setSearching] = useState(false)
  // Back from a course: its page shrinks into its card.
  useShrinkBack(data !== undefined)
  const onActive = useCallback((active: boolean) => setSearching(active), [])

  const subtitle = data
    ? data.studentYear !== null
      ? t('courses.subtitle', {
          year: data.studentYear,
          semester: data.semester,
          academicYear: academicYear(data.academicYear),
        })
      : t('courses.subtitleNoYear', {
          semester: data.semester,
          academicYear: academicYear(data.academicYear),
        })
    : undefined

  // Nothing to search without Campus Virtual: the banner says why.
  const search = usable ? <CourseSearch enabled inline={compact} onActive={onActive} /> : null
  const rows = compact || page.width < CARDS_MIN

  return (
    <div className={compact ? '' : 'mx-auto w-full max-w-295 px-6'}>
      <title>{t('pageTitle', { page: t('nav.courses') })}</title>
      <TopAppBar
        large={compact}
        title={t('courses.title')}
        subtitle={subtitle}
        actions={
          compact ? (
            <AccountButton />
          ) : (
            search && <div className="w-[min(440px,40vw)]">{search}</div>
          )
        }
      />
      <div className={`flex flex-col px-4 ${compact ? 'pb-24' : 'px-2 pb-10'}`}>
        {compact && search && <div className="mb-4">{search}</div>}
        {problem && (
          <CvNotice
            problem={problem}
            context="courses"
            savedAt={data ? list.dataUpdatedAt : null}
            onRetry={() => void list.refetch()}
            retrying={list.isFetching}
            className="mb-3"
          />
        )}
        {data && !problem && <SavedDataNotice query={list} className="mb-3" />}
        {!(searching && compact) && (
          <>
            <AnnouncementsChip enabled={usable} />
            <SignupsStrip enabled={usable} />
          </>
        )}

        {searching && compact ? null : !usable ? null : list.isPending ? (
          list.fetchStatus === 'paused' ? (
            <p role="status" className="m-0 py-6 text-body-l text-on-surface-variant">
              {t('saved.nothingYet')}
            </p>
          ) : (
            <ListSkeleton rows={rows} label={t('courses.loading')} />
          )
        ) : !data ? null : data.groups.every((group) => group.courses.length === 0) ? (
          <EmptyState icon="menuBook" shape="cookie9" title={t('courses.empty.title')}>
            {t('courses.empty.body')}
          </EmptyState>
        ) : (
          <Groups groups={data.groups} rows={rows} compact={compact} />
        )}
      </div>
    </div>
  )
}

function Groups({
  groups,
  rows,
  compact,
}: {
  groups: CvCourseGroup[]
  rows: boolean
  compact: boolean
}) {
  const { t } = useTranslation()
  const facts = useFacts()
  const looks = useCourseLooks()
  const semesterTitle = useSemesterTitle()
  const yourYear = groups.filter((group) => group.kind === 'yourYear')
  const others = groups.filter((group) => group.kind === 'otherYear')
  const faculty = groups.filter((group) => group.kind === 'faculty').flatMap((g) => g.courses)
  const past = groups.filter((group) => group.kind === 'past')

  const many = (courses: CvCourseSummary[]) =>
    rows ? (
      <List>
        {courses.map((course) => (
          <CourseRow key={course.id} facts={facts(course)} />
        ))}
      </List>
    ) : (
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4 p-0">
        {courses.map((course) => (
          <li key={course.id}>
            <CourseCard facts={facts(course)} />
          </li>
        ))}
      </ul>
    )

  return (
    <>
      {yourYear.length > 0 && (
        <section aria-labelledby="courses-your-year">
          <h2 id="courses-your-year" className={GROUP_TITLE}>
            {t('courses.group.year', { year: yourYear[0].year })}
          </h2>
          {yourYear.map((group) =>
            group.semesterState === 'current' ? (
              <section key={`s${group.semester}`} aria-labelledby={`courses-sem-${group.semester}`}>
                <h3 id={`courses-sem-${group.semester}`} className="cp-section-title pt-2">
                  {t('courses.group.thisSemester')}
                </h3>
                {many(group.courses)}
              </section>
            ) : (
              <Collapsible
                key={`s${group.semester}`}
                id={`sem-${group.semester}`}
                title={semesterTitle(group)}
                startOpen={!compact}
                level="h3"
              >
                <List>
                  {group.courses.map((course, index) => (
                    <QuietRow
                      key={course.id}
                      course={course}
                      look={looks(course)}
                      note={group.semesterState === 'upcoming' && index === 0}
                      showStart={group.semesterState === 'upcoming'}
                    />
                  ))}
                </List>
              </Collapsible>
            ),
          )}
        </section>
      )}

      {others.map((group) => (
        <section key={`y${group.year}`} aria-labelledby={`courses-year-${group.year}`}>
          <h2 id={`courses-year-${group.year}`} className={GROUP_TITLE}>
            {group.year !== null
              ? t('courses.group.year', { year: group.year })
              : t('courses.group.otherYears')}
          </h2>
          <p className="m-0 mb-3 px-1 text-body-m text-on-surface-variant">
            {t('courses.group.otherYear', { count: group.courses.length })}
          </p>
          {many(group.courses)}
        </section>
      ))}

      {faculty.length > 0 && (
        <Collapsible
          id="faculty"
          title={t('courses.group.faculty')}
          startOpen={!compact}
          level="h2"
        >
          <FacultyList courses={faculty} />
        </Collapsible>
      )}

      <PastYears groups={past} compact={compact} />
    </>
  )
}

/** "Semester 2, starts 1 March" (or "Earlier this year"). */
function useSemesterTitle() {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const now = useMinute()
  return (group: CvCourseGroup): string => {
    if (group.semesterState === 'earlier') return t('courses.group.earlier')
    const starts = group.courses
      .map((course) => (course.startDate ? Date.parse(course.startDate) : NaN))
      .filter((at) => !Number.isNaN(at) && at > now)
      .sort((a, b) => a - b)[0]
    return starts
      ? t('courses.group.semesterStarts', {
          semester: group.semester,
          date: format.custom(starts, { day: 'numeric', month: 'long' }),
        })
      : t('courses.group.semester', { semester: group.semester })
  }
}

/** Every course's card facts: look, next class, next due. */
function useFacts() {
  const looks = useCourseLooks()
  const classes = useCourseClasses()
  const classLine = useClassLine()
  const due = useCourseDue()
  const dueLine = useDueLine()
  return (course: CvCourseSummary): CourseFacts => {
    const look = looks(course)
    const coming = classes.of(course, course.code.code)
    const next = coming[0] ?? null
    const first = due.of(course.id)[0] ?? null
    return {
      course,
      look,
      next,
      nextLine: next ? classLine(next, classes.now) : null,
      // Without a timetable (no group chosen) nothing is said either way.
      inTimetable: !classes.hasTimetable || Boolean(look?.subject) || coming.length > 0,
      due: first,
      dueLine: first ? dueLine(first, due.now) : null,
    }
  }
}

/** A group that opens and closes in place, remembered on this device. */
function Collapsible({
  id,
  title,
  startOpen,
  level,
  children,
}: {
  id: string
  title: ReactNode
  startOpen: boolean
  level: 'h2' | 'h3'
  children: ReactNode
}) {
  const key = `campuspulse.coursesOpen.${id}`
  const [open, setOpen] = useState(() => {
    const saved = localStorage.getItem(key)
    return saved === null ? startOpen : saved === '1'
  })
  const toggle = () =>
    setOpen((value) => {
      try {
        localStorage.setItem(key, value ? '0' : '1')
      } catch {
        // storage blocked: it just isn't remembered
      }
      return !value
    })
  const Heading = level
  return (
    <section>
      <Heading className={level === 'h2' ? 'm-0 pt-7 pb-1' : 'cp-section-title p-0 pt-3 pb-1'}>
        <button
          type="button"
          className={`cp-state -mx-1 flex w-[calc(100%+8px)] items-center justify-between rounded-md px-1 py-1 text-left ${
            level === 'h2' ? 'text-title-l font-normal' : ''
          }`}
          aria-expanded={open}
          aria-controls={`courses-${id}`}
          onClick={toggle}
        >
          <span>{title}</span>
          <m.span
            animate={{ rotate: open ? 180 : 0 }}
            transition={springs.spatialFast}
            className="grid text-on-surface-variant"
          >
            <Icon name="keyboardArrowDown" />
          </m.span>
        </button>
      </Heading>
      <div id={`courses-${id}`}>
        <Reveal show={open}>{children}</Reveal>
      </div>
    </section>
  )
}

/** Faculty and administration: the first three, then the rest behind Show all. */
function FacultyList({ courses }: { courses: CvCourseSummary[] }) {
  const { t } = useTranslation()
  const looks = useCourseLooks()
  const [all, setAll] = useState(false)
  const first = courses.slice(0, FACULTY_FIRST)
  const rest = courses.slice(FACULTY_FIRST)
  return (
    <>
      <List>
        {first.map((course) => (
          <FacultyRow key={course.id} course={course} look={looks(course)} />
        ))}
      </List>
      {rest.length > 0 && (
        <>
          <Reveal show={all}>
            <List className="mt-0.5">
              {rest.map((course) => (
                <FacultyRow key={course.id} course={course} look={looks(course)} />
              ))}
            </List>
          </Reveal>
          {!all && (
            <button
              type="button"
              className="cp-state mt-1 self-start rounded-full px-3 py-2 text-label-l text-primary"
              onClick={() => setAll(true)}
            >
              {t('courses.showAll', { count: courses.length })}
            </button>
          )}
        </>
      )}
    </>
  )
}

/**
 * Past years, from what CampusPulse kept: one closed row per academic year; opened, its courses
 * as quiet rows with when they were kept. Empty, it says what will appear here.
 */
function PastYears({ groups, compact }: { groups: CvCourseGroup[]; compact: boolean }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<string | null>(null)
  const history = useCvHistory(open !== null)
  const looks = useCourseLooks()
  const format = useDateTimeFormat()
  const keptAt = new Map(
    (history.data?.years ?? []).flatMap((year) =>
      year.courses.map((course) => [course.id, course.keptAt] as const),
    ),
  )
  return (
    <Collapsible id="past" title={t('courses.group.past')} startOpen={!compact} level="h2">
      {groups.length === 0 ? (
        <p className="m-0 px-1 pb-2 text-body-m text-on-surface-variant">
          {t('courses.past.empty')}
        </p>
      ) : (
        <List>
          {groups.map((group) => {
            const year = group.academicYear ?? ''
            const shown = open === year
            return (
              <li key={year}>
                <button
                  type="button"
                  className="cp-item cp-item--past cp-state w-full text-left"
                  aria-expanded={shown}
                  onClick={() => setOpen(shown ? null : year)}
                >
                  <span className="cp-item-lead">
                    <Icon name="history" />
                  </span>
                  <span className="cp-item-body">
                    <span className="text-body-l">{academicYear(year)}</span>
                    <span className="text-body-m text-on-surface-variant">
                      {t('courses.past.count', { count: group.courses.length })}
                    </span>
                  </span>
                  <m.span
                    animate={{ rotate: shown ? 180 : 0 }}
                    transition={springs.spatialFast}
                    className="grid text-on-surface-variant"
                  >
                    <Icon name="keyboardArrowDown" />
                  </m.span>
                </button>
                <Reveal show={shown}>
                  <ul className="m-0 list-none p-0">
                    {group.courses.map((course) => {
                      const kept = keptAt.get(course.id)
                      return (
                        <li key={course.id}>
                          <Link
                            to={coursePath(course.id)}
                            data-origin-key={`course:${course.id}`}
                            onClick={(event) => rememberOrigin(event.currentTarget)}
                            className="cp-item cp-item--past cp-state"
                          >
                            <span className="cp-item-lead">
                              <CourseAvatar look={looks(course)} past />
                            </span>
                            <span className="cp-item-body">
                              <span className="line-clamp-2 text-body-l">{course.fullName}</span>
                            </span>
                            {kept && (
                              <span className="cp-item-trail text-body-s text-on-surface-variant">
                                {t('courses.past.kept', {
                                  date: format.custom(Date.parse(kept), {
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric',
                                  }),
                                })}
                              </span>
                            )}
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </Reveal>
              </li>
            )
          })}
        </List>
      )}
    </Collapsible>
  )
}

function ListSkeleton({ rows, label }: { rows: boolean; label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-2 pt-2">
      <Skeleton className="mb-1 h-5 w-24" />
      {rows ? (
        <div className="flex flex-col gap-0.5">
          <Skeleton className="h-22 rounded-t-lg-inc rounded-b-xs" />
          <Skeleton className="h-22 rounded-xs" />
          <Skeleton className="h-22 rounded-t-xs rounded-b-lg-inc" />
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4">
          <Skeleton className="h-60 rounded-xl" />
          <Skeleton className="h-60 rounded-xl" />
          <Skeleton className="h-60 rounded-xl" />
        </div>
      )}
      <Skeleton className="mt-4 mb-1 h-5 w-40" />
      <div className="flex flex-col gap-0.5">
        <Skeleton className="h-14 rounded-t-lg-inc rounded-b-xs" />
        <Skeleton className="h-14 rounded-xs" />
        <Skeleton className="h-14 rounded-t-xs rounded-b-lg-inc" />
      </div>
    </div>
  )
}
