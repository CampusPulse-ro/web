import { LoadError, NothingSaved } from '../components/LoadStates'
import { waitingOffline } from '../api/queryState'
import { AnimatePresence, m } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { isOpen } from '../activities/items'
import { useDueItems } from '../activities/useDueItems'
import { LOOKS_AHEAD_MS } from '../api/useCampusVirtualActivities'
import { AccountButton } from '../components/AccountButton'
import { Button } from '../components/Button'
import { DueRows } from '../components/DueRows'
import { EmptyState } from '../components/EmptyState'
import { Icon, type IconName } from '../components/Icon'
import { IconButton } from '../components/IconButton'
import { List, SectionTitle } from '../components/List'
import { Pager } from '../components/Pager'
import { SavedDataNotice } from '../components/SavedDataNotice'
import { Segmented } from '../components/Segmented'
import { Skeleton } from '../components/Skeleton'
import { TopAppBar } from '../components/TopAppBar'
import { useSaid } from '../components/useSaid'
import { useWindowClass } from '../design/media'
import { usePageArea } from '../workspace/context'
import { springs } from '../design/motion'
import { WeekTitleCompanion, WeekTitlePart, WeekTitleTail } from '../timetable/WeekTitle'
import { campusDate } from '../i18n/format'
import { useMyTimetable, useSemester, useSettings } from '../timetable/api'
import { ClassPanelHost } from '../timetable/ClassPanel'
import { useClassParam } from '../timetable/classParam'
import { addDays, isWeekend, mondayOf } from '../timetable/dates'
import { useCampusNow, useSubjectLooks, useTimetableText } from '../timetable/hooks'
import { useKeys } from '../timetable/keys'
import {
  classesOn,
  classKind,
  dayOffOf,
  isOutside,
  semesterSpan,
  toClasses,
  weekOf,
  type Cls,
} from '../timetable/model'
import { meaningfulNotes } from '../timetable/notes'
import { SetupPrompt } from '../timetable/SetupPrompt'
import { TimeMoved } from '../timetable/TimeMoved'
import { SubjectLegend, WeekAgenda, WeekGrid } from '../timetable/WeekGrid'

const DATE = /^\d{4}-\d{2}-\d{2}$/
/** A semester with its breaks and exams: how far the coming one's weeks go. */
const SEMESTER_DAYS = 20 * 7

/**
 * The week (prototype D): a calendar or an agenda (they slide the way the choice moves: Agenda
 * comes in from the right), stepped with the arrows, a swipe on the phone or ← →. Expanded windows
 * add the week in numbers, what's due, the subjects and the timetable's notes beside it.
 */
export function WeekPage() {
  const { t } = useTranslation()
  const text = useTimetableText()
  const { compact } = useWindowClass()
  // Two panes when the page area is wide enough: docked panels take width (workspace).
  const { wide: expanded } = usePageArea()
  const now = useCampusNow()
  const settings = useSettings()
  const semester = useSemester()
  const [params, setParams] = useSearchParams()
  const group = settings.data?.studyGroup ?? null

  // On a weekend the useful week is the coming one.
  const thisWeek = mondayOf(isWeekend(now.date) ? addDays(now.date, 2) : now.date)
  const asked = params.get('week')
  const span = semester.data ? semesterSpan(semester.data) : null
  const monday = asked && DATE.test(asked) ? mondayOf(asked) : thisWeek
  const canGoBack = !span || addDays(monday, -7) >= mondayOf(span.from)
  // On into the coming semester once its timetable is there: what was picked for it shows.
  const coming = settings.data?.nextSemester?.startsOn
  const lastDay = [span?.to ?? '', coming ? addDays(coming, SEMESTER_DAYS) : ''].sort().at(-1)!
  const canGoOn = !span || addDays(monday, 7) <= lastDay
  const view = params.get('view') === 'agenda' ? 'agenda' : 'grid'

  const timetable = useMyTimetable(monday, addDays(monday, 6), { enabled: group !== null })
  const classes = useMemo(() => toClasses(timetable.data?.occurrences ?? []), [timetable.data])
  const looks = useSubjectLooks(classes)
  const [, openClass] = useClassParam()
  const [lifted, setLifted] = useState<string | null>(null)
  const openLatest = useRef((c: Cls, lift: boolean) => {
    setLifted(lift ? c.key : null)
    openClass(c.key)
  })
  useEffect(() => {
    openLatest.current = (c: Cls, lift: boolean) => {
      setLifted(lift ? c.key : null)
      openClass(c.key)
    }
  })
  // The same function every render, so the memoised grid and agenda don't redraw for it.
  const open = useCallback(
    (c: Cls, _from: HTMLElement, lift = false) => openLatest.current(c, lift),
    [],
  )

  const [direction, setDirection] = useState(1)
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value === null) next.delete(key)
    else next.set(key, value)
    setParams(next, { replace: true })
  }
  const goWeek = (target: string) => {
    if (target === monday) return
    if ((target < monday && !canGoBack) || (target > monday && !canGoOn)) return
    setDirection(target > monday ? 1 : -1)
    setParam('week', target === thisWeek ? null : target)
  }
  useKeys({
    ArrowLeft: () => goWeek(addDays(monday, -7)),
    ArrowRight: () => goWeek(addDays(monday, 7)),
    t: () => goWeek(thisWeek),
  })

  const week = weekOf(semester.data, monday)
  const off = week === null ? dayOffOf(semester.data, monday) : null
  // Before the semester's first week or after its last one: when classes start again, if a semester is coming.
  const outside = isOutside(semester.data, monday)
  const begins = [span?.from, coming].find((day) => day && day > addDays(monday, 6)) ?? null
  const days = useMemo(
    () => [
      ...[0, 1, 2, 3, 4].map((i) => addDays(monday, i)),
      ...[5, 6].map((i) => addDays(monday, i)).filter((d) => classesOn(classes, d).length > 0),
    ],
    [monday, classes],
  )
  const range = text.dateRange(days[0], days[days.length - 1])
  const title = week ? t('week.title', { week }) : off?.name ? text.calendarName(off.name) : range
  useSaid(monday, title === range ? range : `${title}, ${range}`)
  // The title moves with the calendar between Today and Week where the calendar does (#104).
  const moving = !compact && group !== null
  // The week the page came with: only its calendar has travelled here.
  const [arrived, setArrived] = useState<string | null>(monday)
  if (arrived !== null && arrived !== monday) setArrived(null)

  let content
  if (settings.data === undefined) {
    content = settings.isError ? (
      <LoadFailed onRetry={() => void settings.refetch()} busy={settings.isFetching} />
    ) : waitingOffline(settings) ? (
      <NothingSaved />
    ) : (
      <WeekSkeleton />
    )
  } else if (!group) {
    content = <SetupPrompt settings={settings.data} from={monday} to={addDays(monday, 6)} />
  } else if (timetable.isPending && !timetable.data) {
    content = timetable.fetchStatus === 'paused' ? <NothingSaved /> : <WeekSkeleton />
  } else if (timetable.isError && !timetable.data) {
    content = <LoadFailed onRetry={() => void timetable.refetch()} busy={timetable.isFetching} />
  } else if (off?.kind === 'break' && classes.length === 0) {
    content = (
      <NoClasses
        icon="weekend"
        title={off.name ? text.calendarName(off.name) : t('timetable.break')}
        resumesOn={off.resumesOn}
        onGoThere={goWeek}
      />
    )
  } else if (outside && classes.length === 0) {
    content = (
      <NoClasses
        icon="event"
        title={t('timetable.noClasses')}
        resumesOn={begins}
        onGoThere={goWeek}
      >
        {t('today.noExamDates')}
      </NoClasses>
    )
  } else {
    content = (
      <div className="overflow-x-clip">
        <AnimatePresence mode="popLayout" initial={false} custom={direction}>
          <m.div
            key={monday}
            custom={direction}
            variants={{
              enter: (d: number) => ({ x: d * 48, opacity: 0 }),
              center: { x: 0, opacity: 1 },
              exit: (d: number) => ({ x: d * -48, opacity: 0 }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ x: springs.spatialDefault, opacity: springs.effectsDefault }}
            drag={compact ? 'x' : false}
            dragDirectionLock
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.18}
            dragSnapToOrigin
            onDragEnd={(_, info) => {
              if (info.offset.x < -70 || info.velocity.x < -500) goWeek(addDays(monday, 7))
              else if (info.offset.x > 70 || info.velocity.x > 500) goWeek(addDays(monday, -7))
            }}
          >
            {/* Week ↔ Agenda slides the way the choice moves (Pager) */}
            <Pager
              index={view === 'agenda' ? 1 : 0}
              pages={[
                <WeekGrid
                  key="grid"
                  days={days}
                  classes={classes}
                  looks={looks}
                  semester={semester.data}
                  now={now}
                  compact={compact}
                  morph={!compact}
                  travels={!compact && arrived === monday}
                  onOpen={open}
                  lifted={lifted}
                />,
                <WeekAgenda
                  key="agenda"
                  days={days}
                  classes={classes}
                  looks={looks}
                  semester={semester.data}
                  now={now}
                  onOpen={open}
                />,
              ]}
            />
          </m.div>
        </AnimatePresence>
      </div>
    )
  }

  const notes = meaningfulNotes(timetable.data?.notes ?? [])
  const ready = group !== null && timetable.data !== undefined

  return (
    <div className={compact ? '' : 'mx-auto max-w-370 px-4'}>
      <title>{t('pageTitle', { page: t('nav.week') })}</title>
      <TopAppBar
        large={compact}
        title={<WeekTitlePart part="title" text={title} moving={moving} />}
        subtitle={
          monday === thisWeek ? (
            <Trans
              t={t}
              i18nKey="week.rangeThisWeek"
              values={{ range }}
              components={{
                range: <WeekTitlePart part="range" text={range} moving={moving} />,
                tail: <WeekTitleTail moving={moving} />,
              }}
            />
          ) : week || off ? (
            <WeekTitlePart part="range" text={range} moving={moving} />
          ) : undefined
        }
        actions={
          <>
            <IconButton
              icon="chevronLeft"
              label={t('week.previous')}
              disabled={!canGoBack}
              onClick={() => goWeek(addDays(monday, -7))}
            />
            <IconButton
              icon="chevronRight"
              label={t('week.next')}
              disabled={!canGoOn}
              onClick={() => goWeek(addDays(monday, 7))}
            />
            {compact && <AccountButton />}
          </>
        }
        below={
          group && (
            <WeekTitleCompanion moving={moving} className="mt-4 flex flex-wrap items-center gap-3">
              <Segmented
                label={t('week.view')}
                value={view}
                onChange={(value) => setParam('view', value === 'agenda' ? 'agenda' : null)}
                options={[
                  { value: 'grid', label: t('week.calendar'), icon: 'calendarViewWeek' },
                  { value: 'agenda', label: t('week.agenda'), icon: 'viewAgenda' },
                ]}
                className="min-w-60 flex-1 sm:flex-none"
              />
              {monday !== thisWeek && (
                <button
                  type="button"
                  className="cp-chip cp-state bg-secondary-container text-on-secondary-container"
                  onClick={() => goWeek(thisWeek)}
                >
                  <Icon name="today" size={18} />
                  {t('week.backToThisWeek')}
                </button>
              )}
              {!compact && (
                // For the eyes: as symbols it says nothing read out.
                <span
                  aria-hidden="true"
                  className="ml-auto flex items-center gap-1.5 text-body-s text-on-surface-variant"
                >
                  <Icon name="keyboard" size={16} />
                  {t('week.keys')}
                </span>
              )}
            </WeekTitleCompanion>
          )
        }
      />
      <div
        className={expanded && ready ? 'grid gap-8 px-4' : 'px-3'}
        style={expanded && ready ? { gridTemplateColumns: 'minmax(0, 1fr) 320px' } : undefined}
      >
        <div className="min-w-0">
          <SavedDataNotice query={timetable.data ? timetable : settings} className="mx-1 mb-3" />
          {group && settings.data && (
            <div className="mx-1 mb-3 flex flex-col gap-3 empty:hidden">
              <SetupPrompt settings={settings.data} from={monday} to={addDays(monday, 6)} />
              <TimeMoved subjects={timetable.pickTimeAgain} />
            </div>
          )}
          {content}
          {!expanded && ready && classes.length > 0 && (
            <>
              <h2 className="cp-section-title">{t('week.subjects')}</h2>
              <SubjectLegend classes={classes} looks={looks} />
              <Notes notes={notes} />
            </>
          )}
          {ready && compact && (
            <p className="m-0 mt-8 px-1 text-body-s text-on-surface-variant">{t('week.swipe')}</p>
          )}
        </div>
        {expanded && ready && (
          <aside className="flex flex-col">
            {classes.length > 0 && (
              <>
                <h2 className="cp-section-title">{t('week.inNumbers')}</h2>
                <WeekSummary classes={classes} />
              </>
            )}
            <WeekDue from={monday} to={addDays(monday, 6)} current={monday === thisWeek} />
            {classes.length > 0 && (
              <>
                <h2 className="cp-section-title">{t('week.subjects')}</h2>
                <SubjectLegend classes={classes} looks={looks} oneColumn />
              </>
            )}
            <Notes notes={notes} />
          </aside>
        )}
      </div>
      <ClassPanelHost
        classes={classes}
        looks={looks}
        semester={semester.data}
        now={now}
        lifted={lifted}
        onLanded={() => setLifted(null)}
      />
    </div>
  )
}

/** A week without classes: why, and when they start again, with the way to that week. */
function NoClasses({
  icon,
  title,
  resumesOn,
  onGoThere,
  children,
}: {
  icon: IconName
  title: string
  resumesOn: string | null
  onGoThere: (monday: string) => void
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  return (
    <EmptyState
      icon={icon}
      shape="clover4"
      title={title}
      action={
        resumesOn && (
          <Button
            variant="tonal"
            icon="arrowForward"
            onClick={() => onGoThere(mondayOf(resumesOn))}
          >
            {t('week.goThere')}
          </Button>
        )
      }
    >
      {resumesOn && (
        <p className="m-0">{t('week.classesAgain', { day: text.longDate(resumesOn) })}</p>
      )}
      {children && <p className="m-0">{children}</p>}
    </EmptyState>
  )
}

/** The week in four numbers: classes, hours, courses, labs. */
function WeekSummary({ classes }: { classes: Cls[] }) {
  const { t } = useTranslation()
  const minutes = classes.reduce((total, c) => total + (c.end - c.start), 0)
  const count = (kind: ReturnType<typeof classKind>) =>
    classes.filter((c) => classKind(c) === kind).length
  const facts: [string, number][] = [
    [t('week.facts.classes'), classes.length],
    [t('week.facts.hours'), Math.round((minutes / 60) * 10) / 10],
    [t('week.facts.courses'), count('course')],
    [t('week.facts.labs'), count('lab') + count('seminar') + count('project')],
  ]
  return (
    <dl className="m-0 grid grid-cols-2 gap-3 rounded-xl bg-surface-container p-4">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="text-label-m text-on-surface-variant">{label}</dt>
          <dd className="m-0 text-headline-s tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** What is due in the week: the student's own deadlines and Campus Virtual's. */
function WeekDue({ from, to, current }: { from: string; to: string; current: boolean }) {
  const { t } = useTranslation()
  const due = useDueItems()
  const inWeek = due.items.filter((item) => {
    const day = campusDate(item.dueAt)
    return isOpen(item) && day >= from && day <= to
  })
  // Of a week that is over, or further away than Campus Virtual was asked about, no deadline says nothing.
  const isAsked = to >= campusDate(due.now) && Date.parse(to) < due.now + LOOKS_AHEAD_MS
  if (inWeek.length === 0 && !isAsked) return null
  return (
    <section aria-labelledby="week-due">
      <SectionTitle id="week-due">
        {t(current ? 'week.dueThisWeek' : 'week.dueThatWeek')}
      </SectionTitle>
      <DueRows
        due={due}
        items={inWeek}
        nothing={t(current ? 'week.nothingDue' : 'week.nothingDueThatWeek')}
      />
    </section>
  )
}

/** The timetable's own notes for the year (tutoring hours, sport…), the scaffolding left out. */
function Notes({ notes }: { notes: string[] }) {
  const { t } = useTranslation()
  if (notes.length === 0) return null
  return (
    <section aria-labelledby="week-notes">
      <SectionTitle id="week-notes">{t('week.notes')}</SectionTitle>
      <List>
        {notes.map((note) => (
          <li key={note} className="cp-item text-body-m">
            {note}
          </li>
        ))}
      </List>
    </section>
  )
}

function WeekSkeleton() {
  const { t } = useTranslation()
  return (
    <div role="status" aria-label={t('week.loading')}>
      <Skeleton className="h-130 rounded-xl" />
    </div>
  )
}

function LoadFailed({ onRetry, busy = false }: { onRetry: () => void; busy?: boolean }) {
  const { t } = useTranslation()
  return (
    <LoadError onRetry={onRetry} retrying={busy}>
      {t('timetable.loadFailed')}
    </LoadError>
  )
}
