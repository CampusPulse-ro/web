import type { Semester, StudentSettings, StudyGroup } from './api'
import { addDays } from './dates'

/** The semester after this one, as the settings have it once its timetable is there. */
export type Ahead = NonNullable<StudentSettings['nextSemester']>
/** A semester that hasn't begun. */
export type Coming = Pick<Ahead, 'semesterId' | 'number' | 'startsOn'>

/**
 * What a semester still needs from the student (api #187): a group, when its timetable doesn't have
 * theirs, or its optional subjects and lab times, which are each semester's own. The coming semester can
 * be settled before it begins, and this one stays as it is.
 */
export interface Need {
  what: 'group' | 'subjects'
  /** Null: the semester is under way. */
  coming: Coming | null
  /** Why it needs another group. */
  why?: 'fromAnotherSemester' | 'noLongerOffered'
}

/** The current semester while it hasn't begun: from the last classes of one semester on, through its
 * exams, the API's current one is the next. */
export function notBegun(semester: Semester | null | undefined, today: string): Coming | null {
  const startsOn = semester?.weeks[0]?.startsOn
  return semester && startsOn && startsOn > today
    ? { semesterId: semester.id, number: semester.number, startsOn }
    : null
}

/** What the current semester needs (`coming`: it hasn't begun), then what the one after it does. */
export function needsOf(settings: StudentSettings, coming: Coming | null = null): Need[] {
  const { fromAnotherSemester, noLongerOffered, chooseSubjects, nextSemester: ahead } = settings
  const needs: Need[] = []
  if (fromAnotherSemester || noLongerOffered)
    needs.push({
      what: 'group',
      coming,
      why: fromAnotherSemester ? 'fromAnotherSemester' : 'noLongerOffered',
    })
  else if (chooseSubjects) needs.push({ what: 'subjects', coming })
  if (ahead?.pickGroupAgain) needs.push({ what: 'group', coming: ahead })
  else if (ahead?.chooseSubjects) needs.push({ what: 'subjects', coming: ahead })
  return needs
}

/** From this many days before it begins the timetable asks for what the coming semester needs, as the
 * notifications do. */
const ASKS_FROM = 14

/**
 * What the timetable asks for on the days `from` to `to`. A semester's own days ask for what that one
 * needs, whenever they are looked at; the days before a semester ask for it shortly before it begins.
 */
export function needOn(
  settings: StudentSettings,
  semester: Semester | null | undefined,
  { from, to, today }: { from: string; to: string; today: string },
): Need | null {
  // Read apart, the two may speak of different semesters when one has just ended: nothing is said then.
  if (settings.semesterId && settings.semesterId !== semester?.id) return null
  const next = settings.nextSemester
  const needs = needsOf(settings, notBegun(semester, today))
  if (next && from >= next.startsOn)
    return needs.find(({ coming }) => coming?.semesterId === next.semesterId) ?? null
  const asks = ({ coming }: Need) =>
    !coming ||
    to >= coming.startsOn ||
    (to >= today && addDays(today, ASKS_FROM) >= coming.startsOn)
  return needs.find(asks) ?? null
}

const steps = { group: '/setup', subjects: '/profile/subjects' }
export const stepPath = (what: Need['what'], coming: Coming | null) =>
  steps[what] + (coming ? `?semester=${coming.semesterId}` : '')

/** Where a notification about a group or the subjects leads: it doesn't say of which semester, so to the
 * one that needs it, this one first. Null when none does, as far as these settings know. */
export function stepFor(what: Need['what'], settings: StudentSettings | undefined) {
  const need = settings && needsOf(settings).find((one) => one.what === what)
  return need ? stepPath(what, need.coming) : null
}

/** The semester whose steps are open: the coming one by its id, null for this one (also once a semester
 * that was coming has begun). */
export const aheadOf = (settings: StudentSettings | undefined, semesterId: string | null) =>
  semesterId !== null && settings?.nextSemester?.semesterId === semesterId
    ? settings.nextSemester
    : null

/** "1.2", or with its series "A 1.2". */
export const groupLabel = ({ series, label }: StudyGroup) => (series ? `${series} ${label}` : label)
