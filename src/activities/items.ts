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
      const extension = cmid !== null ? extensions?.get(cmid) : undefined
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
