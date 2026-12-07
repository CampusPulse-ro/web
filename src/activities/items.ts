import type { Deadline } from '../api/client'
import type { CvDeadline } from '../api/useCampusVirtualActivities'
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
      dueAt: number
      done: false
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

/** Both lists as rows, soonest first. Either may be missing (not loaded, not connected). */
export function mergeDue(own: Deadline[] | undefined, cv: CvDeadline[] | undefined): DueItem[] {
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
    ...(cv ?? []).map((deadline): DueItem => ({
      source: 'cv',
      key: `cv:${deadline.id}`,
      ref: deadline.cmid !== null ? cmRef(deadline.cmid) : null,
      title: deadline.activityName || deadline.name,
      dueAt: Date.parse(deadline.dueAt),
      done: false,
      deadline,
    })),
  ]
  return items.sort((a, b) => a.dueAt - b.dueAt || a.key.localeCompare(b.key))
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
