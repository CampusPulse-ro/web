import { LoadError, NothingSaved } from '../components/LoadStates'
import { waitingOffline } from '../api/queryState'
import { AnimatePresence, m } from 'motion/react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { PersonalEmailPrompt } from '../auth/PersonalEmailPrompt'
import { AccountButton } from '../components/AccountButton'
import { Button } from '../components/Button'
import { DueSoon } from '../components/DueSoon'
import { NewestAnnouncement } from '../activities/forum/NewestAnnouncement'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/Icon'
import { IconButton } from '../components/IconButton'
import { LinkUptNudge } from '../components/LinkUptNudge'
import { TwoPanes } from '../components/Pane'
import { SavedDataNotice } from '../components/SavedDataNotice'
import { ShapeBadge } from '../components/Shape'
import { Skeleton } from '../components/Skeleton'
import { TopAppBar } from '../components/TopAppBar'
import { haptic } from '../design/haptics'
import { useWindowClass } from '../design/media'
import { usePageArea } from '../workspace/context'
import { springs } from '../design/motion'
import { WeekTitleCompanion, WeekTitlePart } from '../timetable/WeekTitle'
import { useDateTimeFormat } from '../i18n/format'
import { useMyTimetable, useSemester, useSettings, type Semester } from '../timetable/api'
import { ClassPanelHost } from '../timetable/ClassPanel'
import { useClassParam } from '../timetable/classParam'
import { ClassRow } from '../timetable/ClassRow'
import { DayCard } from '../timetable/DayCard'
import { addDays, hhmm, isWeekend, mondayOf, stepWeekday } from '../timetable/dates'
import { useCampusNow, useSubjectLooks, useTimetableText } from '../timetable/hooks'
import { useKeys } from '../timetable/keys'
import {
  breaksOf,
  classesOn,
  dayOffOf,
  dayStateOf,
  nextClassFrom,
  shortOf,
  toClasses,
  weekOf,
  type Cls,
  type Now,
  type SubjectLook,
} from '../timetable/model'
import { SetupPrompt } from '../timetable/SetupPrompt'
import { SubjectLegend, WeekGrid } from '../timetable/WeekGrid'

const DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Today (prototype D): the date, a card that says what the day is doing now (in class, free,
 * done…), the day's classes with the free time between them, and what's due soon. ← and → (or a
 * swipe on the phone) step through the days. Expanded windows show the week beside it; picking a
 * day there shows it on the left.
 */
export function TodayPage() {
  const { t } = useTranslation()
  const { compact } = useWindowClass()
  // Two panes when the page area is wide enough: docked panels take width (workspace).
  const { wide: expanded } = usePageArea()
  const now = useCampusNow()
  const settings = useSettings()
  const semester = useSemester()
  const [params, setParams] = useSearchParams()
  const dayParam = params.get('day')
  const day = dayParam && DATE.test(dayParam) ? dayParam : now.date
  const group = settings.data?.studyGroup ?? null
  // The shown day's week (for the week pane) and three weeks past today (for "next class").
  const from = [mondayOf(day), mondayOf(now.date)].sort()[0]
  const to = [addDays(day, 6), addDays(now.date, 21)].sort().at(-1) ?? day
  const timetable = useMyTimetable(from, to, { enabled: group !== null })
  const classes = useMemo(() => toClasses(timetable.data?.occurrences ?? []), [timetable.data])
  const looks = useSubjectLooks(classes)
  const [, openClass] = useClassParam()
  const [lifted, setLifted] = useState<string | null>(null)
  const open = (c: Cls, _from: HTMLElement, lift = false) => {
    setLifted(lift ? c.key : null)
    openClass(c.key)
  }

  const go = (date: string) => {
    if (date === now.date && day !== now.date) haptic('selection')
    const next = new URLSearchParams(params)
    if (date === now.date) next.delete('day')
    else next.set('day', date)
    setParams(next, { replace: true })
  }
  useKeys({
    ArrowLeft: () => go(stepWeekday(day, -1)),
    ArrowRight: () => go(stepWeekday(day, 1)),
    t: () => go(now.date),
  })

  const today = (
    <TodayPane
      day={day}
      now={now}
      go={go}
      compact={compact}
      settingsReady={settings.data !== undefined}
      settingsFailed={settings.isError && !settings.data}
      settingsOffline={waitingOffline(settings)}
      settingsRetrying={settings.isFetching}
      retrySettings={() => void settings.refetch()}
      semester={semester.data}
      classes={classes}
      looks={looks}
      timetable={timetable}
      onOpen={open}
    />
  )

  return (
    <>
      <title>{t('pageTitle', { page: t('nav.today') })}</title>
      {/* One tree for one pane and two: a panel docking doesn't build the day again (#206). */}
      <TwoPanes
        single={!expanded}
        side={<div className={expanded || compact ? '' : 'mx-auto max-w-180 px-6'}>{today}</div>}
      >
        <WeekPane
          day={day}
          now={now}
          hasGroup={group !== null}
          semester={semester.data}
          classes={classes}
          looks={looks}
          onSelectDay={go}
          onOpen={open}
          lifted={lifted}
        />
      </TwoPanes>
      <ClassPanelHost
        classes={classes}
        looks={looks}
        semester={semester.data}
        now={now}
        lifted={lifted}
        onLanded={() => setLifted(null)}
      />
    </>
  )
}

type Timetable = ReturnType<typeof useMyTimetable>

function TodayPane({
  day,
  now,
  go,
  compact,
  settingsReady,
  settingsFailed,
  settingsOffline,
  settingsRetrying,
  retrySettings,
  semester,
  classes,
  looks,
  timetable,
  onOpen,
}: {
  day: string
  now: Now
  go: (date: string) => void
  compact: boolean
  settingsReady: boolean
  settingsFailed: boolean
  settingsOffline: boolean
  settingsRetrying: boolean
  retrySettings: () => void
  semester: Semester | null | undefined
  classes: Cls[]
  looks: Map<string, SubjectLook>
  timetable: Timetable
  onOpen: (c: Cls, from: HTMLElement) => void
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const navigate = useNavigate()
  const { user, linkUpt } = useAuth()
  const settings = useSettings()
  const isToday = day === now.date
  const week = weekOf(semester, day)
  const weeks = semester?.weeks.length ?? 0
  const [direction, setDirection] = useState(1)
  const [shownDay, setShownDay] = useState(day)
  if (shownDay !== day) {
    setShownDay(day)
    setDirection(day > shownDay ? 1 : -1)
  }

  const subtitle = isToday
    ? week
      ? t('today.todayWeek', { week, weeks })
      : t('nav.today')
    : week
      ? t('today.week', { week, weeks })
      : undefined

  let body
  if (!settingsReady) {
    body = settingsFailed ? (
      <LoadFailed onRetry={retrySettings} busy={settingsRetrying} />
    ) : settingsOffline ? (
      <NothingSaved />
    ) : (
      <DaySkeleton />
    )
  } else if (settings.data && !settings.data.studyGroup) {
    body = <SetupPrompt settings={settings.data} />
  } else if (semester === null) {
    body = <NoSemester />
  } else if (timetable.isPending && !timetable.data) {
    body = timetable.fetchStatus === 'paused' ? <NothingSaved /> : <DaySkeleton />
  } else if (timetable.isError && !timetable.data) {
    body = <LoadFailed onRetry={() => void timetable.refetch()} busy={timetable.isFetching} />
  } else {
    body = (
      <DayBody
        day={day}
        now={now}
        compact={compact}
        semester={semester}
        classes={classes}
        looks={looks}
        onOpen={onOpen}
      />
    )
  }

  return (
    <>
      <TopAppBar
        large={compact}
        title={text.longDate(day)}
        smallTitle={text.shortDate(day)}
        subtitle={subtitle}
        actions={
          <>
            <IconButton
              icon="chevronLeft"
              label={t('today.previousDay')}
              onClick={() => go(stepWeekday(day, -1))}
            />
            <IconButton
              icon="chevronRight"
              label={t('today.nextDay')}
              onClick={() => go(stepWeekday(day, 1))}
            />
            {compact && <AccountButton />}
          </>
        }
        below={
          !isToday && (
            <button
              type="button"
              className="cp-chip cp-state mt-3 bg-secondary-container text-on-secondary-container"
              onClick={() => go(now.date)}
            >
              <Icon name="today" size={18} />
              {t('today.backToToday')}
            </button>
          )
        }
      />
      <div className="flex flex-col gap-4 px-4 pb-8">
        {isToday && user && (
          <PersonalEmailPrompt
            user={user}
            closedClassName="-mt-4"
            // Profile shows how linking goes (the Microsoft window, then the outcome).
            onLinkUpt={() => {
              void linkUpt()
              navigate('/profile')
            }}
          />
        )}
        {isToday && user && <LinkUptNudge user={user} />}
        {settings.data?.studyGroup && <SetupPrompt settings={settings.data} />}
        <SavedDataNotice query={timetable.data ? timetable : settings} />
        <div className="relative overflow-x-clip">
          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
            <m.div
              key={isToday ? 'today' : day}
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
                if (info.offset.x < -70 || info.velocity.x < -500) go(stepWeekday(day, 1))
                else if (info.offset.x > 70 || info.velocity.x > 500) go(stepWeekday(day, -1))
              }}
            >
              {body}
            </m.div>
          </AnimatePresence>
        </div>
        {isToday && <DueSoon />}
        {isToday && <NewestAnnouncement />}
        {timetable.data && <UpdatedLine timetable={timetable} compact={compact} />}
      </div>
    </>
  )
}

function DayBody({
  day,
  now,
  compact,
  semester,
  classes,
  looks,
  onOpen,
}: {
  day: string
  now: Now
  compact: boolean
  semester: Semester | null | undefined
  classes: Cls[]
  looks: Map<string, SubjectLook>
  onOpen: (c: Cls, from: HTMLElement) => void
}) {
  const { t } = useTranslation()
  const isToday = day === now.date
  const dayClasses = classesOn(classes, day)
  const [showEarlier, setShowEarlier] = useState(false)
  const past = isToday ? dayClasses.filter((c) => c.end <= now.minutes) : []
  const rest = dayClasses.filter((c) => !past.includes(c))
  const breaks = breaksOf(dayClasses).filter((b) => !isToday || b.to > now.minutes)

  // The remaining classes in runs between breaks, each run one grouped list.
  const runs: { classes: Cls[]; breakBefore: (typeof breaks)[number] | null }[] = []
  for (const c of rest) {
    const gap = breaks.find((b) => b.before.key === c.key) ?? null
    if (runs.length === 0 || gap)
      runs.push({ classes: [c], breakBefore: runs.length === 0 ? null : gap })
    else runs[runs.length - 1].classes.push(c)
  }

  // The rows move for a change in the list (a class ends, the earlier ones fold), not for a new
  // width: a panel docking re-lays the page out in one step (#206).
  const order = `${showEarlier} ${rest.map((c) => c.key).join(' ')}`

  return (
    <div>
      {isToday ? (
        <DayCard
          state={dayStateOf(classes, semester, now)}
          classes={classes}
          now={now}
          compact={compact}
          onOpen={onOpen}
        />
      ) : (
        <OtherDaySummary day={day} now={now} semester={semester} classes={classes} />
      )}

      {dayClasses.length > 0 && (
        <section aria-labelledby="day-classes">
          <h2 id="day-classes" className="cp-section-title">
            <span>{isToday ? t('today.classesToday') : t('today.classes')}</span>
            <span className="text-body-s font-normal text-on-surface-variant tabular-nums">
              {t('timetable.fromTo', {
                from: hhmm(dayClasses[0].start),
                to: hhmm(Math.max(...dayClasses.map((c) => c.end))),
              })}
            </span>
          </h2>
          {past.length > 0 && (
            <ul className="cp-list mb-2">
              <li>
                <button
                  type="button"
                  className="cp-item cp-item--past cp-state"
                  aria-expanded={showEarlier}
                  onClick={() => setShowEarlier((value) => !value)}
                >
                  <span className="cp-item-lead">
                    <Icon name="history" />
                  </span>
                  <span className="cp-item-body text-body-l text-on-surface-variant">
                    {past.length === dayClasses.length
                      ? t('today.earlierAllDone', { count: past.length })
                      : t('today.earlier', { count: past.length })}
                  </span>
                  <m.span
                    initial={false}
                    animate={{ rotate: showEarlier ? 180 : 0 }}
                    transition={springs.spatialFast}
                    className="grid text-on-surface-variant"
                  >
                    <Icon name="keyboardArrowDown" />
                  </m.span>
                </button>
              </li>
              <AnimatePresence initial={false}>
                {showEarlier &&
                  past.map((c) => (
                    <m.li
                      key={c.key}
                      className="overflow-hidden"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{
                        height: springs.spatialDefault,
                        opacity: springs.effectsDefault,
                      }}
                    >
                      <ClassRow c={c} now={now} look={looks.get(shortOf(c.o))} onOpen={onOpen} />
                    </m.li>
                  ))}
              </AnimatePresence>
            </ul>
          )}
          {runs.map((run) => (
            <div key={run.classes[0].key}>
              {run.breakBefore && <BreakRow from={run.breakBefore.from} to={run.breakBefore.to} />}
              <ul className="cp-list">
                <AnimatePresence initial={false}>
                  {run.classes.map((c) => (
                    <m.li
                      key={c.key}
                      layout="position"
                      layoutDependency={order}
                      className="overflow-hidden"
                      exit={{ opacity: 0, height: 0 }}
                      transition={{
                        layout: springs.spatialDefault,
                        height: springs.spatialDefault,
                        opacity: springs.effectsFast,
                      }}
                    >
                      <ClassRow c={c} now={now} look={looks.get(shortOf(c.o))} onOpen={onOpen} />
                    </m.li>
                  ))}
                </AnimatePresence>
              </ul>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

/** Thirty minutes or more between two classes, as its own quiet row. */
function BreakRow({ from, to }: { from: number; to: number }) {
  const { t } = useTranslation()
  const text = useTimetableText()
  return (
    <div className="cp-item my-1 bg-transparent">
      <span className="cp-item-lead">
        <Icon name="localCafe" />
      </span>
      <span className="cp-item-body text-body-l">
        <span>
          {t('today.free', { duration: text.duration(to - from) })}
          <span className="text-on-surface-variant tabular-nums">
            {`, ${t('timetable.fromTo', { from: hhmm(from), to: hhmm(to) })}`}
          </span>
        </span>
      </span>
    </div>
  )
}

/** Another day than today, in one line: how many classes and the first, or why there are none. */
function OtherDaySummary({
  day,
  now,
  semester,
  classes,
}: {
  day: string
  now: Now
  semester: Semester | null | undefined
  classes: Cls[]
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const dayClasses = classesOn(classes, day)
  const off = dayOffOf(semester, day)
  let line: string
  if (dayClasses.length) {
    const first = dayClasses[0]
    line = t('today.otherDay', {
      count: dayClasses.length,
      time: hhmm(first.start),
      room: first.o.room ?? '—',
    })
  } else {
    const next = nextClassFrom(classes, addDays(day, 1), 0)
    const why = off?.name
      ? t('today.offNoClasses', { name: text.calendarName(off.name) })
      : isWeekend(day)
        ? t('today.weekendNoClasses')
        : t('timetable.noClasses')
    line = next
      ? t('today.offNext', {
          why,
          when: text.relativeDay(next.date, now.date),
          time: hhmm(next.start),
          short: shortOf(next.o),
          room: next.o.room ?? '—',
        })
      : why
  }
  return (
    <div className="flex items-center gap-4 rounded-xl bg-surface-container p-5">
      <ShapeBadge
        shape={dayClasses.length ? 'cookie12' : 'clover4'}
        size={56}
        fill="var(--color-secondary-container)"
      >
        <Icon
          name={dayClasses.length ? 'event' : off ? 'celebration' : 'eventAvailable'}
          className="text-on-secondary-container"
        />
      </ShapeBadge>
      <p className="m-0 text-body-l">{line}</p>
    </div>
  )
}

/** The week beside Today on expanded windows: pick a day to show it on the left. */
function WeekPane({
  day,
  now,
  hasGroup,
  semester,
  classes,
  looks,
  onSelectDay,
  onOpen,
  lifted,
}: {
  day: string
  now: Now
  hasGroup: boolean
  semester: Semester | null | undefined
  classes: Cls[]
  looks: Map<string, SubjectLook>
  onSelectDay: (date: string) => void
  onOpen: (c: Cls, from: HTMLElement, lift: boolean) => void
  lifted: string | null
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const monday = mondayOf(day)
  const week = weekOf(semester, monday)
  const off = dayOffOf(semester, monday)
  const weekend = [5, 6].map((i) => addDays(monday, i))
  const days = [
    ...[0, 1, 2, 3, 4].map((i) => addDays(monday, i)),
    ...weekend.filter((d) => classesOn(classes, d).length > 0),
  ]
  const weekClasses = classes.filter((c) => c.date >= monday && c.date <= addDays(monday, 6))
  return (
    <div className="px-6 pt-5 pb-8">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <div>
          <h2 className="m-0 text-headline-s">
            <WeekTitlePart
              part="title"
              moving={hasGroup}
              text={
                week
                  ? t('week.title', { week })
                  : off?.name
                    ? text.calendarName(off.name)
                    : t('week.thisWeek')
              }
            />
          </h2>
          <p className="m-0 text-body-m text-on-surface-variant">
            <WeekTitlePart
              part="range"
              moving={hasGroup}
              text={text.dateRange(days[0], days[days.length - 1])}
            />
          </p>
        </div>
        {hasGroup && (
          <WeekTitleCompanion>
            <p className="m-0 text-body-s text-on-surface-variant">{t('today.pickDay')}</p>
          </WeekTitleCompanion>
        )}
      </div>
      {!hasGroup && (
        <div className="pt-12">
          <EmptyState icon="calendarViewWeek" shape="softBurst" title={t('week.noGroupTitle')}>
            {t('week.noGroupBody')}
          </EmptyState>
        </div>
      )}
      {hasGroup && (
        <>
          <WeekGrid
            days={days}
            classes={weekClasses}
            looks={looks}
            semester={semester}
            now={now}
            compact={false}
            morph
            selected={day}
            onSelectDay={onSelectDay}
            onOpen={onOpen}
            lifted={lifted}
          />
          <div className="mt-6">
            <SubjectLegend classes={weekClasses} looks={looks} />
          </div>
        </>
      )}
    </div>
  )
}

/** "From the official timetable. Updated at 14:32." with a way to read it again. */
function UpdatedLine({ timetable, compact }: { timetable: Timetable; compact: boolean }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  return (
    <div className="flex flex-wrap items-center gap-x-2 px-1 text-body-s text-on-surface-variant">
      <Icon name="history" size={16} />
      <span>{t('today.updated', { time: format.time(timetable.dataUpdatedAt) })}</span>
      <Button
        variant="text"
        size="sm"
        className="-my-1"
        loading={timetable.isFetching}
        onClick={() => void timetable.refetch()}
      >
        {t('today.refresh')}
      </Button>
      {!compact && <span className="ml-auto">{t('today.keys')}</span>}
    </div>
  )
}

function DaySkeleton() {
  const { t } = useTranslation()
  return (
    <div role="status" aria-label={t('today.loading')} className="flex flex-col gap-0.5">
      <Skeleton className="mb-6 h-72 rounded-xl-inc" />
      <Skeleton className="h-18 rounded-t-lg-inc rounded-b-xs" />
      <Skeleton className="h-18 rounded-xs" />
      <Skeleton className="h-18 rounded-t-xs rounded-b-lg-inc" />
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

function NoSemester() {
  const { t } = useTranslation()
  return (
    <section className="flex flex-col items-start gap-3 rounded-xl-inc bg-surface-container p-6">
      <ShapeBadge shape="clover4" size={56} fill="var(--color-secondary-container)">
        <Icon name="eventAvailable" className="text-on-secondary-container" />
      </ShapeBadge>
      <h2 className="m-0 mt-1 text-title-l">{t('timetable.noSemesterTitle')}</h2>
      <p className="m-0 text-body-m text-on-surface-variant">{t('timetable.noSemesterBody')}</p>
    </section>
  )
}
