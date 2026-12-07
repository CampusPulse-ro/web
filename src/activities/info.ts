import type { Deadline } from '../api/client'
import { queryClient } from '../api/queryClient'
import {
  cvDeadlinesKey,
  cvProblemOf,
  useCvDeadlines,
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
 * A ref's info, loading what it needs: the student's own deadlines, or Campus Virtual's timeline
 * (what a panel opened from it was found by). `problem` says why Campus Virtual can't answer;
 * `missing`, that the list came without it (deleted, done, hidden).
 */
export function usePanelInfo(ref: PanelRef) {
  const parsed = parseRef(ref)
  const { user } = useAuth()
  const linked = user?.uptLinked ?? false
  const own = useDeadlines()
  const cv = useCvDeadlines(linked && parsed?.kind === 'cm')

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
  const cmid = parsed?.kind === 'cm' ? parsed.cmid : -1
  const problem: InfoProblem | null = !linked ? 'notLinked' : cvProblemOf(cv.error)
  // Without a connection (never made, or the student disconnected) nothing saved from it shows;
  // an expired one or Campus Virtual not answering still shows the saved copy, with its notice.
  const usable = problem !== 'notLinked' && problem !== 'notConnected'
  const found = usable ? pick(cv.data, cmid) : null
  const hint = usable && !found ? activityHint(cmid) : null
  const info = found ? cvInfo(found, false) : hint ? cvInfo(hint, true) : null
  return {
    info,
    pending: linked && cv.isPending && !hint,
    problem,
    missing: cv.isSuccess && !found,
    query: cv,
  }
}
