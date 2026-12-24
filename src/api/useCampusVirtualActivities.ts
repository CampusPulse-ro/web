import { useQuery } from '@tanstack/react-query'
import { api, ApiError, unwrap } from './client'
import { ONLY_WHEN_OPENED } from './comingBack'
import { useOnShow } from './onShow'
import type { components } from './schema'
import { cvCourseListKey, fetchCvCourseList, type CvCourseList } from './useCvCourses'

/** One of the student's Campus Virtual deadlines (Moodle's timeline: what still asks for action). */
export type CvDeadline = components['schemas']['CampusVirtualDeadline']
/** An assignment's rules: dates, drafts, statement, online text and file limits. */
export type CvAssignment = components['schemas']['CampusVirtualAssignment']
/** An assignment, the student's submission and what they may do now. */
export type CvAssignmentDetail = components['schemas']['CampusVirtualAssignmentDetail']
export type CvSubmission = components['schemas']['CampusVirtualSubmission']
/** A course in the student's Campus Virtual list, with the code parsed from its short name. */
export type CvCourseSummary = components['schemas']['CampusVirtualCourseSummary']
/** Any activity's common facts: its intro (sanitised HTML), dates and files. */
export type CvActivity = components['schemas']['CampusVirtualActivity']
export type CvFileRef = components['schemas']['CampusVirtualFileRef']

/**
 * Every Campus Virtual query lives under this root, beside the connection's own status (#83):
 * connecting or disconnecting refreshes them all, and the saved copy keeps them together.
 */
const root = 'campusVirtual'
export const cvDeadlinesKey = [root, 'deadlines'] as const
/** An assignment's detail (rules, submission, actions), as the hand-in answers it too. */
export const cvAssignmentKey = (courseId: number | null, assignmentId: number | null) =>
  [root, 'assignment', courseId, assignmentId] as const

const day = 86_400_000
/** Overdue work still open goes back this far; Moodle's own timeline looks back 14 days. */
const lookBack = 30 * day
/** The rest of the semester and the exams (the API takes at most a year). */
export const LOOKS_AHEAD_MS = 180 * day
/** Campus Virtual answers at most this many entries, oldest first (the API's `MaxEvents`). */
const timelineLimit = 50

/** The timeline from `from` to `to`: a full answer is asked on from its last entry. */
export async function readTimeline(
  from: number,
  to: number,
  signal: AbortSignal,
): Promise<CvDeadline[]> {
  const found = new Map<number, CvDeadline>()
  for (let start = from; ;) {
    const query = { from: new Date(start).toISOString(), to: new Date(to).toISOString() }
    const part = unwrap(
      await api.GET('/me/campus-virtual/deadlines', { params: { query }, signal }),
    )
    const before = found.size
    for (const deadline of part) found.set(deadline.id, deadline)
    const last = part.at(-1)
    if (part.length < timelineLimit || !last || found.size === before) return [...found.values()]
    start = Date.parse(last.dueAt)
  }
}

/**
 * `GET /me/campus-virtual/deadlines`: the student's Campus Virtual timeline, soonest first. An
 * activity leaves it once its action is done (handed in, attempted). Asked only with UPT linked:
 * Campus Virtual connects through it. What is overdue and what comes are two reads: in one, a
 * student with a lot overdue would lose what comes next (`timelineLimit`, #205).
 */
export function useCvDeadlines(enabled: boolean) {
  return useQuery({
    queryKey: cvDeadlinesKey,
    enabled,
    queryFn: async ({ signal }) => {
      const now = Date.now()
      const [late, ahead] = await Promise.all([
        readTimeline(now - lookBack, now, signal),
        readTimeline(now, now + LOOKS_AHEAD_MS, signal),
      ])
      const known = new Set(late.map((deadline) => deadline.id))
      return [...late, ...ahead.filter((deadline) => !known.has(deadline.id))]
    },
  })
}

/**
 * An assignment found by its course module id (what deadlines and links carry): the course's
 * assignments (`GET /me/campus-virtual/assignments?courseId=`), then that one's submission and
 * allowed actions (`GET …/courses/{courseId}/assignments/{assignmentId}`), which Campus Virtual logs
 * as a view: only while it is on show (`useOnShow`).
 */
export function useCvAssignment(courseId: number | null, cmid: number, enabled = true) {
  const onShow = useOnShow()
  const list = useQuery({
    queryKey: [root, 'assignments', courseId],
    enabled: enabled && courseId !== null,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/assignments', {
          params: { query: { courseId: courseId ?? undefined } },
          signal,
        }),
      ),
  })
  const rules = list.data?.find((item) => item.cmid === cmid) ?? null
  const detail = useQuery({
    queryKey: cvAssignmentKey(courseId, rules?.id ?? null),
    enabled: enabled && onShow && courseId !== null && rules !== null,
    ...ONLY_WHEN_OPENED,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/courses/{courseId}/assignments/{assignmentId}', {
          params: { path: { courseId: courseId ?? 0, assignmentId: rules?.id ?? 0 } },
          signal,
        }),
      ),
  })
  return {
    rules,
    detail: detail.data ?? null,
    /** The list came and has no such assignment (removed, hidden, or not one). */
    missing: list.isSuccess && rules === null,
    // A query that isn't asked (no course yet) isn't on its way: not pending for ever.
    isPending:
      (list.isPending && list.fetchStatus !== 'idle') ||
      (rules !== null && detail.isPending && detail.fetchStatus !== 'idle'),
    /** `paused`: offline, waiting to be asked (`waitingOffline`). */
    fetchStatus:
      list.fetchStatus === 'paused' || detail.fetchStatus === 'paused'
        ? 'paused'
        : list.isFetching || detail.isFetching
          ? 'fetching'
          : 'idle',
    error: list.error ?? detail.error,
    isFetching: list.isFetching || detail.isFetching,
    dataUpdatedAt: detail.dataUpdatedAt || list.dataUpdatedAt,
    /** Reads both again; whether Campus Virtual answered. */
    refetch: async () => {
      if ((await list.refetch()).isError) return false
      return rules === null || !(await detail.refetch()).isError
    },
  }
}

/**
 * Why Campus Virtual can't feed a screen, from what a call answered: no connection
 * (`notConnected`), a token Campus Virtual refused (`reconnect`), Campus Virtual down or not
 * answering as Moodle does (`unavailable`), or anything else (`failed`). Null for no error.
 */
export type CvProblem = 'notConnected' | 'reconnect' | 'unavailable' | 'failed'

export function cvProblemOf(error: unknown): CvProblem | null {
  if (!error) return null
  if (error instanceof ApiError) {
    switch (error.type) {
      case 'campus-virtual-not-connected':
        return 'notConnected'
      case 'campus-virtual-reconnect':
        return 'reconnect'
      case 'campus-virtual-unavailable':
      case 'campus-virtual-not-configured':
        return 'unavailable'
    }
    if (error.status === 502 || error.status === 503 || error.status === 504) return 'unavailable'
  }
  return 'failed'
}

/**
 * The student's Campus Virtual courses with their parsed codes (`S1-L-AC-CTIEN4-DSA` → `DSA`),
 * which is how a course finds its timetable subject: the courses list's entry
 * (`GET /me/campus-virtual/courses`), its groups flattened.
 */
export function useCvCourses(enabled: boolean) {
  return useQuery({
    queryKey: cvCourseListKey,
    enabled,
    staleTime: 60_000,
    queryFn: ({ signal }) => fetchCvCourseList(signal),
    select: flatten,
  })
}

const flatten = (list: CvCourseList) => list.groups.flatMap((group) => group.courses)

/** `GET /me/campus-virtual/activities/{cmid}`: an activity's intro and files. */
export function useCvActivity(cmid: number, enabled = true) {
  return useQuery({
    queryKey: [root, 'activity', cmid],
    enabled,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/activities/{cmid}', {
          params: { path: { cmid } },
          signal,
        }),
      ),
  })
}

/** `GET /me/campus-virtual/assignments`: every assignment the student can see, with its rules. */
export function useCvAssignmentList(enabled: boolean) {
  return useQuery({
    queryKey: [root, 'assignments', null],
    enabled,
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/me/campus-virtual/assignments', { signal })),
  })
}
