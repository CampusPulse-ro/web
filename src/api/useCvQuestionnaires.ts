import { useQuery } from '@tanstack/react-query'
import { api, unwrap } from './client'
import { afterWrite } from './once'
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

/** The questionnaire read now, for whether a response arrived. */
export async function readQuestionnaire(cmid: number): Promise<CvQuestionnaire> {
  const questionnaire = unwrap(
    await api.GET('/me/campus-virtual/questionnaires/{cmid}', { params: { path: { cmid } } }),
  )
  queryClient.setQueryData(cvQuestionnaireKey(cmid), questionnaire)
  return questionnaire
}

type Latest = Pick<CvQuestionnaire, 'latest'>
/**
 * Whether a response was sent between two reads (null: Campus Virtual doesn't tell). Only a `sent` one
 * that wasn't there before is: a questionnaire that closes, or that lets nobody read their answers,
 * shows no response in progress either.
 */
export function sentSince({ latest: before }: Latest, { latest: now }: Latest): boolean | null {
  if (now?.status === 'unknown') return null
  if (now?.status !== 'sent') return false
  if (!before) return true
  // Without an id there is only the time. One that has an id now may be the same.
  if ((now.id === null) !== (before.id === null)) return null
  if (now.id === null) return before.status === 'begun' || now.at !== before.at
  // The one begun becomes the sent one. An older one says nothing.
  if (before.status === 'begun') return (now.id ?? Infinity) >= (before.id ?? 0)
  return now.id !== before.id
}

/**
 * Saves the last page and submits the response (can't be undone): the questionnaire read again. Answers
 * the questions for which Campus Virtual then shows something else than was sent (api #198), mostly none.
 */
export async function submitQuestionnaire(
  cmid: number,
  page: number,
  answers: CvQuestionnaireAnswer[],
): Promise<number[]> {
  const result = await api.POST('/me/campus-virtual/questionnaires/{cmid}/submit', {
    params: { path: { cmid } },
    body: { page, answers, confirm: true },
  })
  if (result.data) {
    queryClient.setQueryData(cvQuestionnaireKey(cmid), result.data)
    return []
  }
  // It may have closed, or have the response: what was read before the send says neither.
  void queryClient.invalidateQueries({ queryKey: cvQuestionnaireKey(cmid) })
  afterWrite(result, () => undefined)
  const { differs } = (result.error ?? {}) as { differs?: number[] }
  return Array.isArray(differs) ? differs : []
}

/** A submitted response read back, every answer. */
export function useCvQuestionnaireReview(cmid: number, submissionId: number | null) {
  return useQuery({
    queryKey: [root, 'questionnaire', cmid, 'submission', submissionId],
    enabled: submissionId !== null,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/questionnaires/{cmid}/submissions/{submissionId}', {
          params: { path: { cmid, submissionId: submissionId ?? 0 } },
          signal,
        }),
      ),
  })
}
