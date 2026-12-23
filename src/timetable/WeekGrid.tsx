import { m, type HTMLMotionProps } from 'motion/react'
import {
  memo,
  useCallback,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type CSSProperties,
} from 'react'
import { useTranslation } from 'react-i18next'
import { capital } from '../i18n/format'
import { Icon } from '../components/Icon'
import { List } from '../components/List'
import { SubjectAvatar } from '../components/Shape'
import { springs } from '../design/motion'
import type { Semester } from './api'
import { CellText } from './Cell'
import { cellKind, cellVars } from './cells'
import { ClassRow } from './ClassRow'
import { hhmm } from './dates'
import { useClassLabel, useTimetableText } from './hooks'
import {
  classesOn,
  dayOffOf,
  gridHours,
  KIND_ICON,
  lanesOf,
  phaseOf,
  shortOf,
  type Cls,
  type Now,
  type SubjectLook,
} from './model'

export interface WeekGridProps {
  /** The days shown (Monday to Friday, and a weekend day that has classes). */
  days: string[]
  /** The week's classes, in time order. */
  classes: Cls[]
  looks: Map<string, SubjectLook>
  semester: Semester | null | undefined
  now: Now
  compact: boolean
  /** Wide windows: a cell flies into the class panel, and the calendar moves between pages. */
  morph: boolean
  /** It has just come from the other page: its cells keep their shape on the way. One that only took
   * the place of another week has no way to go, and plain cells cost it far less. */
  travels?: boolean
  /** Today's week pane: the day shown on the left, and picking another. */
  selected?: string | null
  onSelectDay?: (date: string) => void
  onOpen: (c: Cls, from: HTMLElement, lifted: boolean) => void
  /** The cell up in the class panel as its header: its own place stays empty meanwhile. */
  lifted?: string | null
}

/**
 * The week as a calendar. Each cell carries its subject twice (colour and short name) and its
 * kind twice (a course raised, an activity flat, plus each kind's mark), so neither depends on
 * colour. Overlapping classes share their column side by side. One button per cell, with the
 * class's full name.
 *
 * Between Today and Week (wide windows) the whole calendar moves to its new place and size
 * (Sebastian's pick, #104), with the week's title (`WeekTitle`).
 */
function WeekGridView({
  days,
  classes,
  looks,
  semester,
  now,
  compact,
  morph,
  travels = morph,
  selected,
  onSelectDay,
  onOpen,
  lifted = null,
}: WeekGridProps) {
  const { t } = useTranslation()
  const text = useTimetableText()
  // The cells stay as they are while only the day picked changes: their props must too.
  const latest = useRef(onOpen)
  useLayoutEffect(() => {
    latest.current = onOpen
  })
  const open = useCallback<WeekGridProps['onOpen']>((...args) => latest.current(...args), [])
  const hourHeight = compact ? 48 : 58
  const hours = gridHours(classes)
  const top = (minutes: number) => ((minutes - hours.from) / 60) * hourHeight
  const timeColumn = compact ? 30 : 48
  const columns = { gridTemplateColumns: `${timeColumn}px repeat(${days.length}, minmax(0, 1fr))` }
  const showNow = now.minutes >= hours.from && now.minutes <= hours.to
  const hourMarks = Array.from(
    { length: (hours.to - hours.from) / 60 + 1 },
    (_, i) => hours.from / 60 + i,
  )

  return (
    <m.div layoutId={morph ? 'week-calendar' : undefined} transition={springs.spatialDefault}>
      <div className="grid" style={columns}>
        <span />
        {days.map((d) => {
          const isToday = d === now.date
          const isSelected = selected === d
          const label = (
            <>
              <span
                className={`text-label-m ${isToday ? 'text-primary' : 'text-on-surface-variant'}`}
              >
                {text.weekdayShort(d)}
              </span>
              <span
                className={`grid size-8 place-items-center rounded-full text-title-m tabular-nums ${
                  isToday ? 'bg-primary font-bold text-on-primary' : ''
                }`}
              >
                {Number(d.slice(8))}
              </span>
            </>
          )
          return onSelectDay ? (
            <button
              key={d}
              type="button"
              aria-pressed={isSelected}
              aria-label={
                isToday ? t('timetable.dayToday', { day: text.longDate(d) }) : text.longDate(d)
              }
              onClick={() => onSelectDay(d)}
              className="cp-state relative mx-0.5 flex flex-col items-center gap-0.5 rounded-lg py-1.5"
            >
              {isSelected && (
                <m.span
                  layoutId="week-selected-day"
                  className="absolute inset-0 -z-10 rounded-lg bg-secondary-container"
                  transition={springs.spatialFast}
                />
              )}
              {label}
            </button>
          ) : (
            // A reader hears the day's whole date where its classes are.
            <div key={d} aria-hidden="true" className="flex flex-col items-center gap-0.5 py-1.5">
              {label}
            </div>
          )
        })}
      </div>

      <div className="relative mt-2 grid" style={{ ...columns, height: top(hours.to) + 8 }}>
        {hourMarks.map((h) => (
          <div
            key={h}
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0"
            style={{ top: top(h * 60) }}
          >
            <span
              className="absolute -translate-y-1/2 pr-1.5 text-right text-label-s text-on-surface-variant tabular-nums"
              style={{ left: 0, width: timeColumn }}
            >
              {String(h).padStart(2, '0')}
            </span>
            <span
              className="absolute right-0 h-px bg-surface-container-highest"
              style={{ left: timeColumn }}
            />
          </div>
        ))}
        <span />
        {days.map((d) => {
          const dayClasses = classesOn(classes, d)
          const off = dayClasses.length === 0 ? dayOffOf(semester, d) : null
          const lanes = lanesOf(dayClasses)
          const isToday = d === now.date
          const date = text.longDate(d)
          const free = off
            ? t('timetable.offNoClasses', {
                name: off.name ? text.calendarName(off.name) : t('timetable.break'),
              })
            : t('timetable.noClasses')
          return (
            <div
              key={d}
              role="group"
              aria-label={[
                isToday ? t('timetable.dayToday', { day: date }) : date,
                dayClasses.length === 0 ? free : null,
              ]
                .filter(Boolean)
                .join(', ')}
              className={`relative mx-0.5 rounded-md ${
                selected === d ? 'bg-secondary-container/35' : ''
              }`}
            >
              {off && (
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 bottom-2 grid place-items-center rounded-md bg-surface-container"
                >
                  <span
                    className="flex rotate-180 items-center gap-2 text-label-l text-on-surface-variant"
                    style={{ writingMode: 'vertical-rl' }}
                  >
                    <Icon name={off.kind === 'holiday' ? 'celebration' : 'weekend'} size={18} />
                    {off.name ? text.calendarName(off.name) : t('timetable.break')}
                  </span>
                </div>
              )}
              {dayClasses.map((c) => {
                const lane = lanes.get(c.key) ?? { lane: 0, lanes: 1 }
                return (
                  <Cell
                    key={c.key}
                    c={c}
                    look={looks.get(shortOf(c.o))}
                    now={now}
                    top={top(c.start) + 1}
                    height={top(c.end) - top(c.start) - 3}
                    lane={lane.lane}
                    lanes={lane.lanes}
                    compact={compact}
                    morph={morph}
                    travels={travels}
                    lifted={lifted === c.key}
                    onOpen={open}
                  />
                )
              })}
              {/* The line stops at a class, where only its dot shows (the class shades what has gone
                  of it): across one, even behind the text, it looked like the class was struck out. */}
              {isToday && showNow && (
                <>
                  <NowMark
                    top={top(now.minutes)}
                    travels={travels}
                    className="inset-x-0 z-5 h-0.5"
                  />
                  <NowMark
                    top={top(now.minutes)}
                    travels={travels}
                    className={`left-0 z-20 -translate-x-1/2 rounded-full ${compact ? 'size-2.5' : 'size-3'}`}
                  />
                </>
              )}
            </div>
          )
        })}
      </div>
    </m.div>
  )
}

/** A part of the line that marks the time now, moving with it (and, like the cells, keeping its place
 * and shape while the calendar travels between pages). */
function NowMark({
  top,
  travels,
  className,
}: {
  top: number
  travels: boolean
  className: string
}) {
  return (
    <CellSurface
      travels={travels}
      aria-hidden="true"
      className={`pointer-events-none absolute -translate-y-1/2 bg-live ${className}`}
      style={{
        top,
        transition: 'top var(--duration-spatial-default) var(--ease-spatial-default)',
      }}
    />
  )
}

const Cell = memo(function Cell({
  c,
  look,
  now,
  top,
  height,
  lane,
  lanes,
  compact,
  morph,
  travels,
  lifted,
  onOpen,
}: {
  c: Cls
  look: SubjectLook | undefined
  now: Now
  top: number
  height: number
  lane: number
  lanes: number
  compact: boolean
  morph: boolean
  travels: boolean
  lifted: boolean
  onOpen: WeekGridProps['onOpen']
}) {
  const label = useClassLabel()
  const phase = phaseOf(c, now)
  const radius = compact ? 9 : 12
  const gap = lanes > 1 ? 2 : 0
  const position: CSSProperties = {
    top,
    height,
    left: `calc(${(lane / lanes) * 100}% + ${lane ? gap / 2 : 0}px)`,
    width: `calc(${100 / lanes}% - ${gap}px)`,
    borderRadius: radius,
  }
  const elapsed =
    phase === 'now' ? `${Math.round(((now.minutes - c.start) / (c.end - c.start)) * 100)}%` : null
  const vars = {
    ...cellVars(look?.tone ?? 4, phase === 'past'),
    ...(elapsed ? { '--b-elapsed': elapsed } : {}),
  } as CSSProperties
  return (
    <button
      type="button"
      aria-label={label(c, now, true)}
      onClick={(event) => onOpen(c, event.currentTarget, morph)}
      className="cp-cell-btn absolute z-10 text-left"
      style={{ ...position, ...vars }}
    >
      <CellSurface
        travels={travels}
        data-cell={c.key}
        data-kind={cellKind(c)}
        data-now={phase === 'now'}
        className="cp-cell"
        style={{ borderRadius: radius, opacity: lifted ? 0 : 1 }}
      >
        {/* `layout` keeps the text undistorted while its cell moves and resizes */}
        <CellSurface
          travels={travels}
          className={`absolute inset-0 z-1 flex flex-col ${
            compact
              ? lanes > 1
                ? 'p-1'
                : 'py-1 pr-1.5 pl-1.5'
              : lanes > 1
                ? 'p-1.5'
                : 'py-1.5 pr-2 pl-2.5'
          }`}
        >
          <CellText c={c} compact={compact} height={height} narrow={compact && lanes > 1} />
        </CellSurface>
      </CellSurface>
    </button>
  )
})

/**
 * A layer of a cell or of the time line: a motion span where it moves (wide windows: with the calendar between
 * pages), a plain one where nothing moves it: a week of motion components cost the change its speed
 * (#131).
 */
function CellSurface({ travels, ...props }: { travels: boolean } & ComponentProps<'span'>) {
  return travels ? (
    <m.span layout transition={springs.spatialDefault} {...(props as HTMLMotionProps<'span'>)} />
  ) : (
    <span {...props} />
  )
}

/** Which subject is which (shape, colour, short and full name), and how each kind of class looks. */
export function SubjectLegend({
  classes,
  looks,
  oneColumn = false,
}: {
  classes: Cls[]
  looks: Map<string, SubjectLook>
  oneColumn?: boolean
}) {
  const { t } = useTranslation()
  const subjects = new Map<string, string>()
  for (const c of classes) subjects.set(shortOf(c.o), c.o.subject)
  const items = [...subjects.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  if (items.length === 0) return null
  return (
    <div>
      <ul
        className={`m-0 grid list-none gap-x-4 gap-y-2 p-0 ${
          oneColumn ? 'grid-cols-1' : 'sm:grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {items.map(([short, name]) => {
          const look = looks.get(short)
          return (
            <li key={short} className="flex items-center gap-3">
              <SubjectAvatar
                short={short}
                tone={look?.tone ?? 4}
                shape={look?.shape ?? 'circle'}
                size={32}
              />
              <span className="min-w-0 text-body-m">{name}</span>
            </li>
          )
        })}
      </ul>
      <ul className="m-0 mt-4 flex list-none flex-col gap-2 p-0" aria-label={t('timetable.kinds')}>
        {(['course', 'activity'] as const).map((kind) => (
          <li key={kind} className="flex items-center gap-3 text-body-m">
            <span
              aria-hidden="true"
              className="relative h-7 w-11 flex-none rounded-sm"
              style={cellVars(4, false)}
            >
              <span data-kind={kind} className="cp-cell" />
            </span>
            <span className="flex items-center gap-1 text-subject-4">
              {(kind === 'course' ? (['course'] as const) : (['lab', 'seminar'] as const)).map(
                (k) => (
                  <Icon key={k} name={KIND_ICON[k]} size={16} />
                ),
              )}
            </span>
            <span>
              {kind === 'course' ? t('timetable.legendCourse') : t('timetable.legendActivity')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The week as a list, day by day: the better phone view for a full week, and for screen readers. */
function WeekAgendaView({
  days,
  classes,
  looks,
  semester,
  now,
  onOpen,
}: {
  days: string[]
  classes: Cls[]
  looks: Map<string, SubjectLook>
  semester: Semester | null | undefined
  now: Now
  onOpen: (c: Cls, from: HTMLElement) => void
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  return (
    <div>
      {days.map((d) => {
        const dayClasses = classesOn(classes, d)
        const off = dayOffOf(semester, d)
        const isToday = d === now.date
        return (
          <section key={d} aria-label={text.longDate(d)}>
            <h3 className={`cp-section-title ${isToday ? '' : 'text-on-surface-variant'}`}>
              <span className="flex items-center gap-2">
                {capital(text.longDate(d))}
                {isToday && (
                  <span className="cp-chip cp-chip--small bg-secondary-container text-on-secondary-container">
                    {t('nav.today')}
                  </span>
                )}
              </span>
              {dayClasses.length > 0 && (
                <span className="text-body-s font-normal text-on-surface-variant tabular-nums">
                  {t('timetable.fromTo', {
                    from: hhmm(dayClasses[0].start),
                    to: hhmm(Math.max(...dayClasses.map((c) => c.end))),
                  })}
                </span>
              )}
            </h3>
            {dayClasses.length > 0 ? (
              <List>
                {dayClasses.map((c) => (
                  <li key={c.key}>
                    <ClassRow c={c} now={now} look={looks.get(shortOf(c.o))} onOpen={onOpen} />
                  </li>
                ))}
              </List>
            ) : (
              <p className="m-0 flex items-center gap-2 px-1 py-2 text-body-m text-on-surface-variant">
                <Icon name={off ? 'celebration' : 'eventAvailable'} size={20} />
                {off?.name
                  ? t('timetable.offNoClasses', { name: text.calendarName(off.name) })
                  : t('timetable.noClasses')}
              </p>
            )}
          </section>
        )
      })}
    </div>
  )
}

/**
 * Memoised: opening a class (the address changes, the Week page renders again) doesn't redraw
 * every cell of the week, which kept the panel from showing at once on a phone.
 */
export const WeekGrid = memo(WeekGridView)
export const WeekAgenda = memo(WeekAgendaView)
