import { useQuery } from '@tanstack/react-query'
import { api, unwrap } from './client'
import { afterWrite, type Counted } from './once'
import { queryClient } from './queryClient'
import type { components } from './schema'

type Schemas = components['schemas']
export type CvQuestionnaire = Schemas['CampusVirtualQuestionnaire']
export type CvQuestionnairePage = Schemas['CampusVirtualQuestionnairePage']
export type CvQuestionnaireQuestion = Schemas['CampusVirtualQuestionnaireQuestion']
export type CvQuestionnaireAnswer = Schemas['CampusVirtualQuestionnaireAnswer']
export type CvQuestionnaireReview = Schemas['CampusVirtualQuestionnaireReview']
export type CvQuestionnaireMove = Schemas['CampusVirtualQuestionnaireMove']

const root = 'campusVirtual'
export const cvQuestionnaireKey = (cmid: number) => [root, 'questionnaire', cmid] as const

/**
 * `GET /me/campus-virtual/questionnaires/{cmid}` (api #105): name, intro, whether the student can
 * answer (Moodle's notice when not), a response in progress, the submitted ones. Read again when
 * the window comes back (it may have been answered on Campus Virtual meanwhile).
 */
export function useCvQuestionnaire(cmid: number, enabled = true) {
  return useQuery({
    queryKey: cvQuestionnaireKey(cmid),
    enabled,
    refetchOnWindowFocus: 'always',
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/questionnaires/{cmid}', {
          params: { path: { cmid } },
          signal,
        }),
      ),
  })
}

/** A page's typed questions with what was saved so far (no saved copy: it's being answered). */
export async function questionnairePage(cmid: number, page: number) {
  return unwrap(
    await api.GET('/me/campus-virtual/questionnaires/{cmid}/pages/{page}', {
      params: { path: { cmid, page } },
    }),
  )
}

/** Saves a page (its answers become exactly these) and moves on or back: the page moved to. */
export async function saveQuestionnairePage(
  cmid: number,
  page: number,
  answers: CvQuestionnaireAnswer[],
  move: CvQuestionnaireMove,
) {
  return unwrap(
    await api.POST('/me/campus-virtual/questionnaires/{cmid}/pages/{page}', {
      params: { path: { cmid, page } },
      body: { answers, move },
    }),
  )
}

/** How many responses the student has sent, read now: one more means that one arrived. */
export async function countResponses(cmid: number): Promise<Counted> {
  const questionnaire = unwrap(
    await api.GET('/me/campus-virtual/questionnaires/{cmid}', { params: { path: { cmid } } }),
  )
  queryClient.setQueryData(cvQuestionnaireKey(cmid), questionnaire)
  // One that can't be answered any more says nothing: it may have closed just then, and Campus Virtual
  // then lists a response that was only begun among the sent ones (measured on the test Moodle).
  if (!questionnaire.canAnswer) return { count: 0, blind: true }
  // One that lists none of the student's own may just not show them.
  const { length } = questionnaire.submissions
  return { count: length, blind: length === 0 }
}

/** Saves the last page and submits the response (can't be undone): the questionnaire read again. */
export async function submitQuestionnaire(
  cmid: number,
  page: number,
  answers: CvQuestionnaireAnswer[],
) {
  const questionnaire = afterWrite(
    await api.POST('/me/campus-virtual/questionnaires/{cmid}/submit', {
      params: { path: { cmid } },
      body: { page, answers, confirm: true },
    }),
    () => void queryClient.invalidateQueries({ queryKey: cvQuestionnaireKey(cmid) }),
  )
  if (questionnaire) queryClient.setQueryData(cvQuestionnaireKey(cmid), questionnaire)
}

/** A submitted response read back, every answer. */
export function useCvQuestionnaireReview(cmid: number, submissionId: number) {
  return useQuery({
    queryKey: [root, 'questionnaire', cmid, 'submission', submissionId],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/questionnaires/{cmid}/submissions/{submissionId}', {
          params: { path: { cmid, submissionId } },
          signal,
        }),
      ),
  })
}
