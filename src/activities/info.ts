import type { Deadline } from '../api/client'
import { queryClient } from '../api/queryClient'
import {
  cvDeadlinesKey,
  cvProblemOf,
  useCvActivity,
  useCvCourses,
  useCvDeadlines,
  type CvActivity,
  type CvCourseSummary,
  type CvDeadline,
  type CvProblem,
} from '../api/useCampusVirtualActivities'
import { useDeadlines } from '../api/useDeadlines'
import { useAuth } from '../auth'
import type { CourseRef } from './courseLook'
import { activityHint } from './hints'
import { kindOf, type ActivityKind } from './kinds'
import { activityUrl } from './links'
import { parseRef, type PanelRef } from './refs'

/** What a panel's header, a shelf chip and the activity view know about a ref. */
export type PanelInfo =
  | {
      kind: 'cv'
      cmid: number
      title: string
      module: string
      activity: ActivityKind
      course: CourseRef | null
      deadline: CvDeadline
      /** Campus Virtual's own page for it (note 7). */
      cvUrl: string | null
      /** From what was kept when it opened: it isn't on the timeline now. */
      gone: boolean
    }
  | { kind: 'own'; title: string; deadline: Deadline }

export type InfoProblem = CvProblem | 'notLinked'

/** The deadline an activity is shown by: its due or closing date before an opening one. */
function pick(list: CvDeadline[] | undefined, cmid: number): CvDeadline | null {
  const matches = (list ?? []).filter((item) => item.cmid === cmid)
  return matches.find((item) => item.eventType !== 'open') ?? matches[0] ?? null
}

function cvInfo(deadline: CvDeadline, gone: boolean): PanelInfo {
  return {
    kind: 'cv',
    cmid: deadline.cmid ?? 0,
    title: deadline.activityName || deadline.name,
    module: deadline.module,
    activity: kindOf(deadline.module),
    course: deadline.course ?? null,
    deadline,
    cvUrl: activityUrl({
      module: deadline.module,
      cmid: deadline.cmid,
      link: deadline.url,
      courseId: deadline.course?.id,
    }),
    gone,
  }
}

/**
 * A ref's info from what is already loaded (no request): for a snackbar or announcement that
 * names a panel outside a component.
 */
export function cachedPanelInfo(ref: PanelRef): PanelInfo | null {
  const parsed = parseRef(ref)
  if (!parsed) return null
  if (parsed.kind === 'deadline') {
    const own = queryClient
      .getQueryData<Deadline[]>(['me', 'deadlines'])
      ?.find((item) => item.id === parsed.id)
    return own ? { kind: 'own', title: own.title, deadline: own } : null
  }
  const found = pick(queryClient.getQueryData<CvDeadline[]>(cvDeadlinesKey), parsed.cmid)
  if (found) return cvInfo(found, false)
  const hint = activityHint(parsed.cmid)
  return hint ? cvInfo(hint, true) : null
}

/**
 * An activity that isn't on the timeline (handed in, nothing to do, or opened from a link) as a
 * deadline-shaped record, from `GET /me/campus-virtual/activities/{cmid}`: its latest date stands
 * for the due date (an assignment's own dates come from its rules).
 */
function fromActivity(activity: CvActivity, courses: CvCourseSummary[] | undefined): CvDeadline {
  const course = courses?.find((item) => item.id === activity.courseId)
  const last = [...activity.dates].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0]
  return {
    id: -activity.cmid,
    name: activity.name,
    activityName: activity.name,
    module: activity.modName,
    cmid: activity.cmid,
    eventType: 'due',
    dueAt: last?.at ?? new Date().toISOString(),
    overdue: false,
    url: activity.cvUrl,
    course: {
      id: activity.courseId,
      shortName: course?.shortName ?? '',
      fullName: course?.fullName ?? '',
    },
    actionName: null,
  }
}

/**
 * A ref's info, loading what it needs: the student's own deadlines, or Campus Virtual's timeline
 * (what a panel opened from it was found by); off the timeline, what this tab kept when it showed
 * it, else the activity itself. `problem` says why Campus Virtual can't answer; `missing`, that
 * nothing has it (deleted, hidden).
 */
export function usePanelInfo(ref: PanelRef) {
  const parsed = parseRef(ref)
  const { user } = useAuth()
  const linked = user?.uptLinked ?? false
  const own = useDeadlines()
  const cv = useCvDeadlines(linked && parsed?.kind === 'cm')
  const cmid = parsed?.kind === 'cm' ? parsed.cmid : -1
  const problem: InfoProblem | null = !linked ? 'notLinked' : cvProblemOf(cv.error)
  // Without a connection (never made, or the student disconnected) nothing saved from it shows;
  // an expired one or Campus Virtual not answering still shows the saved copy, with its notice.
  const usable = parsed?.kind === 'cm' && problem !== 'notLinked' && problem !== 'notConnected'
  const found = usable ? pick(cv.data, cmid) : null
  const hint = usable && !found ? activityHint(cmid) : null
  const offTimeline = usable && cv.isSuccess && !found && !hint
  const activity = useCvActivity(cmid, offTimeline)
  const courses = useCvCourses(offTimeline)

  if (parsed?.kind === 'deadline') {
    const deadline = own.data?.find((item) => item.id === parsed.id) ?? null
    return {
      info: deadline ? ({ kind: 'own', title: deadline.title, deadline } as PanelInfo) : null,
      pending: own.isPending,
      problem: null as InfoProblem | null,
      missing: own.isSuccess && !deadline,
      query: own,
    }
  }
  const info = found
    ? cvInfo(found, false)
    : hint
      ? cvInfo(hint, true)
      : activity.data
        ? cvInfo(fromActivity(activity.data, courses.data), true)
        : null
  return {
    info,
    pending: linked && (cv.isPending || (offTimeline && activity.isPending)) && !hint,
    problem,
    missing: cv.isSuccess && !info && !activity.isPending,
    query: cv,
  }
}
