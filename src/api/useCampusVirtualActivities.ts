import { useQueries, useQuery } from '@tanstack/react-query'
import { apiBase } from '../config'
import { api, ApiError, unwrap } from './client'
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
const lookAhead = 180 * day

/**
 * `GET /me/campus-virtual/deadlines`: the student's Campus Virtual timeline, soonest first. An
 * activity leaves it once its action is done (handed in, attempted). Asked only with UPT linked:
 * Campus Virtual connects through it.
 */
export function useCvDeadlines(enabled: boolean) {
  return useQuery({
    queryKey: cvDeadlinesKey,
    enabled,
    queryFn: async ({ signal }) => {
      const now = Date.now()
      const from = new Date(now - lookBack).toISOString()
      const to = new Date(now + lookAhead).toISOString()
      return unwrap(
        await api.GET('/me/campus-virtual/deadlines', { params: { query: { from, to } }, signal }),
      )
    },
  })
}

/**
 * An assignment found by its course module id (what deadlines and links carry): the course's
 * assignments (`GET /me/campus-virtual/assignments?courseId=`), then that one's submission and
 * allowed actions (`GET …/courses/{courseId}/assignments/{assignmentId}`).
 */
export function useCvAssignment(courseId: number | null, cmid: number, enabled = true) {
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
    enabled: enabled && courseId !== null && rules !== null,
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
    isPending: list.isPending || (rules !== null && detail.isPending),
    error: list.error ?? detail.error,
    isFetching: list.isFetching || detail.isFetching,
    dataUpdatedAt: detail.dataUpdatedAt || list.dataUpdatedAt,
    refetch: async () => {
      await list.refetch()
      if (rules) await detail.refetch()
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

/** Several assignments' details at once (the overdue ones on Deadlines: is there an extension?). */
export function useCvAssignmentDetails(which: { courseId: number; id: number }[]) {
  return useQueries({
    queries: which.map(({ courseId, id }) => ({
      queryKey: cvAssignmentKey(courseId, id),
      queryFn: async ({ signal }: { signal: AbortSignal }) =>
        unwrap(
          await api.GET('/me/campus-virtual/courses/{courseId}/assignments/{assignmentId}', {
            params: { path: { courseId, assignmentId: id } },
            signal,
          }),
        ),
    })),
  })
}

/**
 * Opens one of the student's Campus Virtual files in a new tab, through a link that works without
 * our token for a few minutes (`POST /me/campus-virtual/files/{fileId}/link`). The tab opens at
 * once, on the click (a tab opened after waiting is blocked as a pop-up), and goes to the file
 * when the link comes; it closes again if there is none.
 */
export async function openCvFile(fileId: string, download = false): Promise<boolean> {
  const tab = window.open('about:blank', '_blank')
  if (tab) tab.opener = null
  try {
    const link = unwrap(
      await api.POST('/me/campus-virtual/files/{fileId}/link', { params: { path: { fileId } } }),
    )
    const base = apiBase || window.location.origin
    const url = new URL(link.url, base.endsWith('/') ? base : `${base}/`)
    if (download) url.searchParams.set('download', 'true')
    if (tab) tab.location.href = url.toString()
    else window.open(url.toString(), '_blank', 'noopener')
    return true
  } catch {
    tab?.close()
    return false
  }
}
