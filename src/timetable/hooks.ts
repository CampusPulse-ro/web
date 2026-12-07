import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isLanguage } from '../i18n'
import { campusDate, campusInstant, campusTime, useDateTimeFormat } from '../i18n/format'
import type { ActivityKind, CalendarName } from './api'
import { useGroupChoices, useMySubjects, useSettings } from './api'
import { daysFrom, hhmm, minutesOf } from './dates'
import { phaseOf, shortOf, subjectLooks, type Cls, type Now } from './model'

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

/**
 * Each subject's colour and shape, from the subjects the student takes in their group (the
 * group's fixed subjects and their own choices), so a subject keeps its look every week. Until
 * those have loaded, from the classes on screen.
 */
export function useSubjectLooks(classes: Cls[]) {
  const settings = useSettings()
  const group = settings.data?.studyGroup?.id
  const choices = useGroupChoices(group)
  const mine = useMySubjects()
  return useMemo(() => {
    if (choices.data && mine.data) {
      const chosen = new Set(mine.data.map((subject) => subject.subjectId))
      const names = choices.data
        .filter((subject) => subject.choice === 'fixed' || chosen.has(subject.id))
        .map((subject) => subject.shortName ?? subject.name)
      // A class from outside the group's list (rare) still gets a look.
      return subjectLooks([...names, ...classes.map((c) => shortOf(c.o))])
    }
    return subjectLooks(classes.map((c) => shortOf(c.o)))
  }, [choices.data, mine.data, classes])
}

/** A campus date as an instant to format: noon on campus, inside that day in any time zone. */
export function campusNoon(date: string): Date {
  return campusInstant(date, '12:00') ?? new Date(NaN)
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
      c.o.room ? t('timetable.inRoom', { room: c.o.room }) : null,
      phaseOf(c, now) === 'now'
        ? t('timetable.now')
        : phaseOf(c, now) === 'past'
          ? t('timetable.finished')
          : null,
    ]
      .filter(Boolean)
      .join(', ')
}
