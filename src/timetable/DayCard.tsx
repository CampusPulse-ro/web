import NumberFlow from '@number-flow/react'
import type { ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Icon, type IconName } from '../components/Icon'
import { ShapeBadge } from '../components/Shape'
import { VisuallyHidden } from '../components/VisuallyHidden'
import { WavyProgress } from '../components/WavyProgress'
import { easing } from '../design/motion'
import { capital } from '../i18n/format'
import { hhmm } from './dates'
import { useTimetableText } from './hooks'
import {
  shortOf,
  timeRange,
  STATE_SHAPES,
  type Cls,
  type DayState,
  type HolidayOnTheWay,
  type Now,
  isOnline,
} from './model'
import { directionsUrl, useRoomPlace } from './place'

type Look = 'live' | 'calm' | 'rest'

/**
 * Every state sits in the same quiet card; only the badge changes colour. A class on or about to
 * start gets the live hue in small doses (a deep live-tone badge, the pulsing dot, the wave).
 */
const LOOKS: Record<Look, { badge: string; onBadge: string }> = {
  live: { badge: 'var(--color-live-quiet)', onBadge: 'text-on-live-quiet' },
  calm: { badge: 'var(--color-primary-container)', onBadge: 'text-on-primary-container' },
  rest: { badge: 'var(--color-secondary-container)', onBadge: 'text-on-secondary-container' },
}

const lookOf = (s: DayState): Look =>
  s.kind === 'now' || s.kind === 'soon'
    ? 'live'
    : s.kind === 'later' || s.kind === 'break'
      ? 'calm'
      : 'rest'

type Unit = 'min' | 'minLeft' | 'minFree'

/**
 * Today's card, like an Android home-screen widget: what the day is doing right now, at a glance.
 * Its badge is the signature: a shape per state (starting soon, in class, free, done, day off)
 * that morphs when the state changes, with the minutes rolling inside it.
 */
export function DayCard({
  state,
  now,
  compact,
  onOpen,
}: {
  state: DayState
  now: Now
  compact: boolean
  onOpen: (c: Cls, from: HTMLElement) => void
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const place = useRoomPlace()
  const look = LOOKS[lookOf(state)]
  const target: Cls | null = state.kind === 'done' || state.kind === 'off' ? state.next : state.cls

  const amount = (minutes: number, unit: Unit) => {
    if (minutes < 100)
      return { big: minutes, unit: t(`today.card.units.${unit}`, { count: minutes }) }
    const rest = minutes % 60
    return {
      big: Math.floor(minutes / 60),
      hours: true,
      unit: rest
        ? t(`today.card.units.${unit}Hours`, { minutes: rest })
        : unit === 'min'
          ? null
          : t(`today.card.units.${unit}HoursOnly`),
    }
  }
  const number = (minutes: number, unit: Unit) => {
    const value = amount(minutes, unit)
    return (
      <span className={`flex flex-col items-center ${look.onBadge}`}>
        <NumberFlow
          value={value.big}
          suffix={value.hours ? ` ${t('today.card.units.hour')}` : undefined}
          trend={-1}
          className="font-semibold font-narrow tabular-nums"
          style={{ fontSize: compact ? 36 : 40, lineHeight: 1 }}
          format={{ useGrouping: false }}
          spinTiming={{ duration: 410, easing: easing.spatialDefault }}
          transformTiming={{ duration: 410, easing: easing.spatialDefault }}
        />
        {value.unit && <span className="mt-0.5 text-label-m font-narrow">{value.unit}</span>}
      </span>
    )
  }
  const glyph = (name: IconName) => (
    <span className={look.onBadge}>
      <Icon name={name} size={40} />
    </span>
  )

  const roomBlock = (c: Cls) => {
    const where = place(c.o.roomLocation)
    return (
      <>
        <p
          className="m-0 mt-3 font-semibold font-narrow tabular-nums"
          style={{ fontSize: compact ? 44 : 52, lineHeight: 1.05, letterSpacing: -0.5 }}
        >
          {c.o.room ?? t('timetable.noRoom')}
        </p>
        {where && c.o.roomLocation && (
          <p className="m-0 mt-1 flex flex-wrap items-center gap-x-2 text-body-m text-on-surface-variant">
            <span>{where}</span>
            <a
              href={directionsUrl(c.o.roomLocation)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('rooms.location.directionsTo', {
                building: c.o.roomLocation.building.shortName,
              })}
              className="cp-state pointer-events-auto relative z-10 -mx-1 inline-flex items-center gap-1 rounded-full px-1 font-medium text-primary no-underline"
            >
              <Icon name="directions" size={16} />
              {t('rooms.location.directions')}
            </a>
          </p>
        )}
        <p className="m-0 mt-3 text-title-l">{c.o.subject}</p>
        <p className="m-0 mt-0.5 text-body-l text-on-surface-variant">
          {c.o.teacher
            ? t('today.card.kindTimeTeacher', {
                kind: text.kinds(c.o.kinds),
                time: timeRange(c),
                teacher: c.o.teacher,
              })
            : t('today.card.kindTime', { kind: text.kinds(c.o.kinds), time: timeRange(c) })}
        </p>
      </>
    )
  }

  /** "Then 16:00 VVHS in B515", "Next: tomorrow 08:00 DD in A204" */
  const nextLine = (c: Cls | null, lead: string) => {
    if (!c) return null
    const when = c.date === now.date ? '' : `${text.relativeDay(c.date, now.date)} `
    return (
      <Trans
        t={t}
        i18nKey={
          c.o.room && isOnline(c.o.room) ? 'today.card.nextLineOnline' : 'today.card.nextLine'
        }
        values={{ lead, when, time: hhmm(c.start), short: shortOf(c.o), room: c.o.room ?? '—' }}
        components={{ b: <b className="font-semibold tabular-nums" /> }}
      />
    )
  }

  const nextDay = (next: Cls | null) => {
    if (!next) return <p className="m-0 mt-3 text-title-l">{t('today.card.nothingAhead')}</p>
    return (
      <>
        <p className="m-0 mt-3 text-body-l text-on-surface-variant">{t('today.card.nextClass')}</p>
        <p
          className="m-0 mt-1 font-semibold font-narrow tabular-nums first-letter:uppercase"
          style={{ fontSize: 40, lineHeight: 1.1 }}
        >
          {`${text.relativeDay(next.date, now.date)} ${hhmm(next.start)}`}
        </p>
        <p className="m-0 mt-2 text-title-l">
          {t('today.card.shortAt', { short: shortOf(next.o), place: text.place(next.o.room) })}
        </p>
        <p className="m-0 mt-0.5 text-body-l text-on-surface-variant">
          {t('today.card.subjectUntil', {
            subject: next.o.subject,
            kind: text.kinds(next.o.kinds).toLowerCase(),
            time: hhmm(next.end),
          })}
        </p>
      </>
    )
  }

  const holidayNote = (holidays: HolidayOnTheWay[]) =>
    holidays.length === 0 ? null : (
      <span className="flex items-start gap-2">
        <Icon name="celebration" size={20} />
        <span>
          {holidays
            .map((h) =>
              t('today.card.holidayIs', {
                day: capital(text.weekday(h.date)),
                name: text.calendarName(h.name),
              }),
            )
            .join(' · ')}
        </span>
      </span>
    )

  let eyebrow: string
  let line: ReactNode
  let badge: ReactNode
  let announce: string
  let main: ReactNode = null
  let footer: ReactNode = null

  switch (state.kind) {
    case 'soon':
    case 'later': {
      const c = state.cls
      eyebrow =
        state.kind === 'soon'
          ? state.until <= 5
            ? t('today.card.startingNow')
            : t('today.card.nextClass')
          : t('today.card.firstToday')
      line = t('today.card.startsAt', { time: hhmm(c.start) })
      badge = number(state.until, 'min')
      announce = t('today.card.announceAt', {
        short: shortOf(c.o),
        place: text.place(c.o.room),
        time: hhmm(c.start),
      })
      main = roomBlock(c)
      const { then } = state
      const only = state.kind === 'later' || state.first
      footer = then
        ? nextLine(then, t(then.start === c.start ? 'today.card.sameTime' : 'today.card.then'))
        : only
          ? t('today.card.onlyToday')
          : t('today.card.lastToday')
      break
    }
    case 'now': {
      const c = state.cls
      eyebrow = t('today.card.inClass')
      line = t('today.card.until', { time: hhmm(c.end) })
      badge = number(state.left, 'minLeft')
      announce = t('today.card.announceUntil', {
        short: shortOf(c.o),
        place: text.place(c.o.room),
        time: hhmm(c.end),
      })
      main = (
        <>
          {roomBlock(c)}
          <div className="mt-4">
            <WavyProgress
              value={state.progress}
              label={t('today.card.progress')}
              valueText={t('today.card.leftSpoken', { left: text.duration(state.left) })}
              color="var(--color-live)"
              track="var(--color-surface-container-highest)"
            />
          </div>
        </>
      )
      footer = state.next
        ? nextLine(
            state.next,
            state.next.start <= now.minutes
              ? t('today.card.sameTime')
              : state.next.start === c.end
                ? t('today.card.straightAfter')
                : t('today.card.next'),
          )
        : state.after
          ? nextLine(state.after, t('today.card.lastThenNext'))
          : t('today.card.lastToday')
      break
    }
    case 'break': {
      const c = state.cls
      eyebrow = t('today.card.free')
      line = t('today.card.until', { time: hhmm(c.start) })
      badge = number(state.until, 'minFree')
      announce = t('today.card.announceAt', {
        short: shortOf(c.o),
        place: text.place(c.o.room),
        time: hhmm(c.start),
      })
      main = (
        <>
          <p className="m-0 mt-3 text-body-l text-on-surface-variant">
            {t('today.card.nextClass')}
          </p>
          {roomBlock(c)}
        </>
      )
      break
    }
    case 'done': {
      eyebrow = t('today.card.done')
      line = t('today.card.allOver', { count: state.count })
      badge = glyph('taskAlt')
      announce = state.next
        ? t('today.card.announceNext', {
            when: text.relativeDay(state.next.date, now.date),
            time: hhmm(state.next.start),
          })
        : ''
      main = nextDay(state.next)
      footer = holidayNote(state.holidays)
      break
    }
    case 'off': {
      const name = state.dayOff?.name ? text.calendarName(state.dayOff.name) : null
      eyebrow =
        state.why === 'holiday' || state.why === 'break'
          ? (name ?? t('timetable.break'))
          : state.why === 'weekend'
            ? t('today.card.weekend')
            : t('today.card.noClassesToday')
      line =
        state.why === 'holiday'
          ? t('today.card.holidayLine')
          : state.why === 'break' && state.dayOff?.kind === 'break' && state.dayOff.resumesOn
            ? t('today.card.breakLine', { day: text.longDate(state.dayOff.resumesOn) })
            : state.why === 'outside'
              ? t('today.noExamDates')
              : t('today.card.isFree', { day: capital(text.weekday(now.date)) })
      badge = glyph(
        state.why === 'holiday'
          ? 'celebration'
          : state.why === 'weekend' || state.why === 'break'
            ? 'weekend'
            : state.why === 'outside'
              ? 'event'
              : 'eventAvailable',
      )
      announce = state.next
        ? t('today.card.announceNext', {
            when: text.relativeDay(state.next.date, now.date),
            time: hhmm(state.next.start),
          })
        : ''
      main = nextDay(state.next)
      footer = holidayNote(state.holidays)
      break
    }
  }

  return (
    <article
      className={`relative overflow-hidden rounded-xl-inc bg-surface-container-high ${
        compact ? 'px-5 pt-4.5 pb-5' : 'px-6 pt-5.5 pb-6'
      }`}
    >
      {target && (
        <button
          type="button"
          className="cp-state absolute inset-0 z-0"
          style={{ borderRadius: 'inherit' }}
          aria-label={t('today.card.details', {
            subject: target.o.subject,
            time: hhmm(target.start),
            room: target.o.room ?? '',
          })}
          onClick={(event) => onOpen(target, event.currentTarget)}
        />
      )}
      <div className="pointer-events-none relative">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 pt-1">
            <h2
              className={`m-0 flex items-center gap-2 text-title-m font-bold ${
                lookOf(state) === 'live' ? 'text-live' : ''
              }`}
            >
              {lookOf(state) === 'live' && <span className="cp-live-dot" aria-hidden="true" />}
              {eyebrow}
            </h2>
            <p className="m-0 mt-0.5 text-body-m text-on-surface-variant">{line}</p>
          </div>
          <ShapeBadge shape={STATE_SHAPES[state.kind]} size={compact ? 100 : 112} fill={look.badge}>
            {badge}
          </ShapeBadge>
        </div>
        {main}
        {footer && <div className="mt-4 text-body-l">{footer}</div>}
      </div>
      <VisuallyHidden live>{announce ? `${eyebrow}: ${announce}` : eyebrow}</VisuallyHidden>
    </article>
  )
}
