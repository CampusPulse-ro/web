import { useQuery } from '@tanstack/react-query'
import { api, unwrap } from './client'
import { afterWrite, type Counted } from './once'
import { queryClient } from './queryClient'
import type { components } from './schema'

type Schemas = components['schemas']
export type CvFeedback = Schemas['CampusVirtualFeedback']
export type CvFeedbackPage = Schemas['CampusVirtualFeedbackPage']
export type CvFeedbackItem = Schemas['CampusVirtualFeedbackItem']
export type CvFeedbackAnswer = Schemas['CampusVirtualFeedbackAnswer']
export type CvFeedbackMove = Schemas['CampusVirtualFeedbackMove']
export type CvFeedbackSubmitted = Schemas['CampusVirtualFeedbackSubmitted']

const root = 'campusVirtual'
export const cvFeedbackKey = (cmid: number) => [root, 'feedback', cmid] as const

/**
 * `GET /me/campus-virtual/feedbacks/{cmid}` (api #107): Moodle's own survey: whether the student
 * can answer (and why not), whether and when they submitted, a response in progress. Read again
 * when the window comes back.
 */
export function useCvFeedback(cmid: number, enabled = true) {
  return useQuery({
    queryKey: cvFeedbackKey(cmid),
    enabled,
    refetchOnWindowFocus: 'always',
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/feedbacks/{cmid}', {
          params: { path: { cmid } },
          signal,
        }),
      ),
  })
}

/** A page (from 1) of typed items with what was saved so far. */
export async function feedbackPage(cmid: number, page: number) {
  return unwrap(
    await api.GET('/me/campus-virtual/feedbacks/{cmid}/pages/{page}', {
      params: { path: { cmid, page } },
    }),
  )
}

/** Saves a page and moves on (every required item answered) or back: the page moved to. */
export async function saveFeedbackPage(
  cmid: number,
  page: number,
  answers: CvFeedbackAnswer[],
  move: CvFeedbackMove,
) {
  return unwrap(
    await api.POST('/me/campus-virtual/feedbacks/{cmid}/pages/{page}', {
      params: { path: { cmid, page } },
      body: { answers, move },
    }),
  )
}

/** When the student last answered, read now: a later time is one more. For anonymous answers Campus
 * Virtual gives no time, so a second one doesn't show. */
export async function countAnswers(cmid: number): Promise<Counted> {
  const feedback = unwrap(
    await api.GET('/me/campus-virtual/feedbacks/{cmid}', { params: { path: { cmid } } }),
  )
  queryClient.setQueryData(cvFeedbackKey(cmid), feedback)
  const { submitted, submittedAt } = feedback
  const at = submittedAt === null ? null : Date.parse(submittedAt)
  return { count: submitted ? (at ?? 1) : 0, blind: submitted && at === null }
}

/** Saves the last page and submits (can't be undone): the activity again and Moodle's page after. */
export async function submitFeedback(cmid: number, page: number, answers: CvFeedbackAnswer[]) {
  const submitted = afterWrite(
    await api.POST('/me/campus-virtual/feedbacks/{cmid}/submit', {
      params: { path: { cmid } },
      body: { page, answers, confirm: true },
    }),
    () => void queryClient.invalidateQueries({ queryKey: cvFeedbackKey(cmid) }),
  )
  if (submitted) queryClient.setQueryData(cvFeedbackKey(cmid), submitted.feedback)
  return submitted
}
