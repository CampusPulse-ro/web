import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isLanguage } from '../i18n'
import { campusDate, campusInstant, campusTime, useDateTimeFormat } from '../i18n/format'
import type { ActivityKind, CalendarName } from './api'
import { useGroupChoices, useMySubjects, useSettings } from './api'
import { daysFrom, hhmm, minutesOf } from './dates'
import {
  phaseOf,
  shortOf,
  stableLook,
  subjectLooks,
  type Cls,
  type Now,
  type SubjectLook,
  isOnline,
} from './model'

function campusNow(): Now {
  const at = Date.now()
  return { date: campusDate(at), minutes: minutesOf(campusTime(at)) }
}

/**
 * Campus wall-clock now, moved on at every minute boundary, so countdowns, "now" and "finished"
 * change by themselves while a page is open.
 */
export function useCampusNow(): Now {
  const [now, setNow] = useState(campusNow)
  useEffect(() => {
    let timer = 0
    const tick = () => {
      setNow(campusNow())
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50)
    }
    timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50)
    return () => window.clearTimeout(timer)
  }, [])
  return now
}

/** A subject the student takes: its name as classes show it, and its Campus Virtual course. */
export interface TakenSubject {
  short: string
  campusVirtualUrl: string | null
}

/**
 * The one source of a subject's colour and shape, for every screen (Week, Today, Deadlines,
 * Courses, panels): the subjects the student takes (their group's fixed subjects and their own
 * choices), in name order, each with its own look, so no two of them look alike and a subject
 * keeps its look from week to week. Anything else (a class from outside that list, a Campus
 * Virtual course that is no subject of theirs) gets a look from a hash of its name, the same
 * every time. `subjects` is null until the list has loaded (a saved copy usually has it).
 */
export function useLooks() {
  const settings = useSettings()
  const group = settings.data?.studyGroup?.id
  const choices = useGroupChoices(group)
  const mine = useMySubjects()
  const subjects = useMemo<TakenSubject[] | null>(() => {
    if (settings.data && !group) return []
    if (!choices.data || !mine.data) return null
    const chosen = new Set(mine.data.map((subject) => subject.subjectId))
    return choices.data
      .filter((subject) => subject.choice === 'fixed' || chosen.has(subject.id))
      .map((subject) => ({
        short: subject.shortName ?? subject.name,
        campusVirtualUrl: subject.campusVirtualUrl,
      }))
  }, [settings.data, group, choices.data, mine.data])
  const indexed = useMemo(
    () => subjectLooks((subjects ?? []).map((subject) => subject.short)),
    [subjects],
  )
  const lookOf = useCallback(
    (name: string): SubjectLook => indexed.get(name) ?? stableLook(lookKey(name)),
    [indexed],
  )
  return { lookOf, subjects }
}

/** A name as a hash key: letters and digits only, upper case (`Vvhs` = `VVHS`). */
export const lookKey = (name: string) => name.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '')

/** The looks of the classes on screen, by subject (`useLooks`, for components that take a map). */
export function useSubjectLooks(classes: Cls[]) {
  const { lookOf } = useLooks()
  return useMemo(
    () => new Map(classes.map((c) => [shortOf(c.o), lookOf(shortOf(c.o))] as const)),
    [classes, lookOf],
  )
}

const noons = new Map<string, number>()

/** A campus date as an instant to format: noon on campus, inside that day in any time zone. */
export function campusNoon(date: string): Date {
  let at = noons.get(date)
  if (at === undefined) {
    // Reading campus time takes two formatter passes: kept per date (a page asks for the same
    // few dates on every render). A new Date each time, so no caller can change the kept one.
    if (noons.size > 1000) noons.clear()
    at = campusInstant(date, '12:00')?.getTime() ?? NaN
    noons.set(date, at)
  }
  return new Date(at)
}

/** The timetable's words and dates in the UI language. */
export function useTimetableText() {
  const { t, i18n } = useTranslation()
  const format = useDateTimeFormat()
  const language = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : 'en'
  const custom = (date: string, options: Intl.DateTimeFormatOptions) =>
    format.custom(campusNoon(date), options)

  const longDate = (date: string) =>
    custom(date, { weekday: 'long', day: 'numeric', month: 'long' })
  const shortDate = (date: string) =>
    custom(date, { weekday: 'short', day: 'numeric', month: 'short' })
  const weekday = (date: string) => custom(date, { weekday: 'long' })

  return {
    /** "Tuesday 8 December" */
    longDate,
    /** "Tue 8 Dec" */
    shortDate,
    /** "22 February" */
    dayMonth: (date: string) => custom(date, { day: 'numeric', month: 'long' }),
    /** "Tuesday" */
    weekday,
    /** "Tue" */
    weekdayShort: (date: string) => custom(date, { weekday: 'short' }),
    /** "7–11 December" */
    dateRange: (from: string, to: string) =>
      format.range(campusNoon(from), campusNoon(to), { day: 'numeric', month: 'long' }),
    /** "today", "tomorrow", "Thursday" (within the coming week), else "Tue 15 Dec". */
    relativeDay: (date: string, today: string) => {
      const days = daysFrom(today, date)
      if (days === 0) return t('time.today')
      if (days === 1) return t('time.tomorrow')
      if (days > 1 && days < 7) return weekday(date)
      return shortDate(date)
    },
    /** "12 min", "1 h 20 min", "2 h" */
    duration: (minutes: number) => {
      if (minutes < 60) return t('time.minutes', { count: minutes })
      const hours = Math.floor(minutes / 60)
      const rest = minutes % 60
      return rest
        ? t('time.hoursMinutes', { hours, minutes: rest })
        : t('time.hours', { count: hours })
    },
    /** Where a class is, after its kind or subject: " in A204", ", online", nothing without a room. */
    place: (room: string | null) =>
      room === null
        ? ''
        : isOnline(room)
          ? t('timetable.place.online')
          : t('timetable.place.room', { room }),
    /** "room A204", "online" */
    room: (room: string) =>
      isOnline(room) ? t('timetable.online') : t('timetable.inRoom', { room }),
    /** "Lab / Project" */
    kinds: (kinds: ActivityKind[]) => kinds.map((kind) => t(`classKind.${kind}`)).join(' / '),
    /** A holiday's or a break's name in the UI language. */
    calendarName: (name: CalendarName) => name[language],
  }
}

/** A class's full name for screen readers: subject, kind, (day,) times, room, now or finished. */
export function useClassLabel() {
  const { t } = useTranslation()
  const text = useTimetableText()
  return (c: Cls, now: Now, withDay = false) =>
    [
      c.o.subject,
      text.kinds(c.o.kinds),
      withDay ? text.longDate(c.date) : null,
      t('timetable.fromTo', { from: hhmm(c.start), to: hhmm(c.end) }),
      c.o.room ? text.room(c.o.room) : null,
      phaseOf(c, now) === 'now'
        ? t('timetable.now')
        : phaseOf(c, now) === 'past'
          ? t('timetable.finished')
          : null,
    ]
      .filter(Boolean)
      .join(', ')
}
