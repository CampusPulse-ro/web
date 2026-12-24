import type { Deadline } from '../api/client'
import type { CvAssignment, CvDeadline } from '../api/useCampusVirtualActivities'
import { campusDate, daysBetween, isoWeekday } from '../i18n/format'
import { cmRef, deadlineRef, type PanelRef } from './refs'

/**
 * One row of Deadlines (and Today's "Due soon"): a Campus Virtual deadline or one of the
 * student's own. Campus Virtual's leave its timeline once done (handed in, attempted), so only
 * the student's own can be ticked off here.
 */
export type DueItem =
  | {
      source: 'cv'
      /** Unique per row: an activity can have two dates (a quiz opening and closing). */
      key: string
      ref: PanelRef | null
      title: string
      /** The extension's date when the student has one, else the timeline's. */
      dueAt: number
      done: false
      /** An assignment past its cut-off: nothing can be done there any more. */
      closed: boolean
      extended: boolean
      /**
       * Past its due date and gone from Campus Virtual's timeline (handed in, or nothing left to
       * do): known only from the assignments list, which doesn't say which (#185).
       */
      ended?: boolean
      deadline: CvDeadline
    }
  | {
      source: 'own'
      key: string
      ref: PanelRef
      title: string
      dueAt: number
      done: boolean
      deadline: Deadline
    }

/**
 * Both lists as rows, soonest first. Either may be missing (not loaded, not connected). An
 * assignment's rules (`assignments`, by course module id) say when its cut-off is; `extensions`
 * (by course module id) the student's extension where one was read.
 */
export function mergeDue(
  own: Deadline[] | undefined,
  cv: CvDeadline[] | undefined,
  {
    assignments,
    extensions,
    now,
  }: {
    assignments?: Map<number, CvAssignment>
    extensions?: Map<number, number>
    now?: number
  } = {},
): DueItem[] {
  const at = now ?? Date.now()
  const items: DueItem[] = [
    ...(own ?? []).map((deadline): DueItem => ({
      source: 'own',
      key: `own:${deadline.id}`,
      ref: deadlineRef(deadline.id),
      title: deadline.title,
      dueAt: Date.parse(deadline.dueAt),
      done: deadline.done,
      deadline,
    })),
    ...(cv ?? []).map((deadline): DueItem => {
      const timeline = Date.parse(deadline.dueAt)
      const cmid = deadline.cmid
      // The student's extension, when the API knows it (#195): on the timeline's entry, else the list's.
      const extension = deadline.extensionDue
        ? Date.parse(deadline.extensionDue)
        : cmid !== null
          ? extensions?.get(cmid)
          : undefined
      const extended = extension !== undefined && extension > timeline
      const rules =
        deadline.module === 'assign' && cmid !== null ? assignments?.get(cmid) : undefined
      const cutoff = rules?.cutoffAt ? Date.parse(rules.cutoffAt) : null
      return {
        source: 'cv',
        key: `cv:${deadline.id}`,
        ref: cmid !== null ? cmRef(cmid) : null,
        title: deadline.activityName || deadline.name,
        dueAt: extended ? extension : timeline,
        done: false,
        closed: cutoff !== null && cutoff < at && !(extended && extension > at),
        extended,
        deadline,
      }
    }),
  ]
  return items.sort((a, b) => a.dueAt - b.dueAt || a.key.localeCompare(b.key))
}

/**
 * Assignments whose due date has passed and that Campus Virtual's timeline no longer lists
 * (handed in, or nothing left to do there), from the assignments list alone (#185): never their
 * detail, which Campus Virtual logs as a view. `listed`: course module ids already shown.
 */
export function pastAssignments(
  assignments: CvAssignment[] | undefined,
  listed: Set<number>,
  now: number,
): DueItem[] {
  return (assignments ?? []).flatMap((assignment): DueItem[] => {
    const dueAt = assignment.dueAt ? Date.parse(assignment.dueAt) : NaN
    // An extension still running means it isn't past yet (#195).
    const extension = assignment.extensionDue ? Date.parse(assignment.extensionDue) : NaN
    if (!(dueAt < now) || extension >= now || listed.has(assignment.cmid)) return []
    const deadline: CvDeadline = {
      id: -assignment.cmid,
      name: assignment.name,
      activityName: assignment.name,
      module: 'assign',
      cmid: assignment.cmid,
      eventType: 'due',
      dueAt: assignment.dueAt as string,
      overdue: false,
      url: null,
      course: { id: assignment.courseId, shortName: '', fullName: assignment.courseName },
      actionName: null,
      extensionDue: assignment.extensionDue,
    }
    return [
      {
        source: 'cv',
        key: `cvpast:${assignment.cmid}`,
        ref: cmRef(assignment.cmid),
        title: assignment.name,
        dueAt,
        done: false,
        closed: false,
        extended: false,
        ended: true,
        deadline,
      },
    ]
  })
}

/** Still to do: not ticked off, and not an assignment past its cut-off. */
export const isOpen = (item: DueItem) => !item.done && !(item.source === 'cv' && item.closed)

/**
 * Today's few rows (`items` soonest first): the latest overdue one, then what comes. More overdue
 * ones only when nothing comes, so work left undone for weeks doesn't hide the next deadline (as on
 * the phone, #205); all of them are on Deadlines.
 */
export function dueSoon(items: DueItem[], now: number, count = 3): DueItem[] {
  const open = items.filter(isOpen)
  const ahead = open.filter((item) => item.dueAt >= now)
  const late = open.filter((item) => item.dueAt < now)
  const room = Math.max(1, count - ahead.length)
  return [...late.slice(-room), ...ahead].slice(0, count)
}

/** What one course wants next (`items` soonest first): what is due next, and only when nothing is, the late
 * one that passed last. An old one that can still be handed in doesn't hide the next. */
export function dueNext<Item extends { dueAt: number }>(items: Item[], now: number): Item | null {
  return items.find((item) => item.dueAt >= now) ?? items.at(-1) ?? null
}

/** Late ones shown on Deadlines before "Show all": an assignment without a cut-off stays late for
 * good, and a semester of them would hide what is due next (the phone app's rule too). */
const LATE_SHOWN = 3

/** The late ones, the last to pass first, and how many of them "Show all" would add. */
export function lateFirst(late: DueItem[], all: boolean): { shown: DueItem[]; more: number } {
  const newest = [...late].sort((a, b) => b.dueAt - a.dueAt)
  return {
    shown: all ? newest : newest.slice(0, LATE_SHOWN),
    more: Math.max(0, newest.length - LATE_SHOWN),
  }
}

export type Bucket = 'overdue' | 'today' | 'tomorrow' | 'thisWeek' | 'later'
export const buckets: readonly Bucket[] = ['overdue', 'today', 'tomorrow', 'thisWeek', 'later']

/** Which group a deadline that isn't done goes in, by the campus calendar. */
export function bucketOf(dueAt: number, now: number): Bucket {
  if (dueAt < now) return 'overdue'
  const today = campusDate(now)
  const days = daysBetween(today, campusDate(dueAt))
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  // The rest of this week, up to Sunday.
  if (days <= 7 - isoWeekday(today)) return 'thisWeek'
  return 'later'
}
