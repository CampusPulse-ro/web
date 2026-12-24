import { useQuery } from '@tanstack/react-query'
import { ApiError, api, sendForm, unwrap } from './client'
import { queryClient } from './queryClient'
import { fromClosedPage } from './fromClosedPage'
import type { components } from './schema'

type Schemas = components['schemas']
export type CvQuiz = Schemas['CampusVirtualQuiz']
export type CvQuizAttempt = Schemas['CampusVirtualQuizAttempt']
export type CvQuizRules = Schemas['CampusVirtualQuizRules']
export type CvQuizReview = Schemas['CampusVirtualQuizReview']
export type CvQuizReviewQuestion = Schemas['CampusVirtualQuizReviewQuestion']
export type CvQuizResponse = Schemas['CampusVirtualQuizResponse']
export type CvQuizPage = Schemas['CampusVirtualQuizAttemptPage']
export type CvQuizAttemptInfo = Schemas['CampusVirtualQuizAttemptInfo']
export type CvQuizQuestion = Schemas['CampusVirtualQuizQuestion']
export type CvQuizInput = Schemas['CampusVirtualQuizInput']
export type CvQuizGap = Schemas['CampusVirtualQuizGap']
/** `typedAt`: when the student gave it, on the clock of `serverTime`; the last one given counts. */
export type CvQuizAnswer = Schemas['CampusVirtualQuizAnswer']
export type CvQuizUpdate = Schemas['CampusVirtualQuizAttemptUpdate']
export type CvQuizSummary = Schemas['CampusVirtualQuizAttemptSummary']
/** `leftOut`: the questions whose last answers or files didn't get in (given later elsewhere, closed, or
 * too late). */
export type CvQuizFinish = Schemas['CampusVirtualQuizAttemptFinish']
/** A finish: `confirm`, the student said so twice; `timeUp`, its time is up; the answers that may not be
 * saved, and the questions whose files arrived too late to be saved (`filesKept`). */
export type CvQuizFinishRequest = {
  confirm: boolean
  timeUp: boolean
  answers: CvQuizAnswer[]
  filesKept?: number[]
}
export type CvQuestionState = Schemas['CampusVirtualQuestionState']

const root = 'campusVirtual'
export const cvQuizKey = (cmid: number) => [root, 'quiz', cmid] as const
export const cvQuizReviewKey = (cmid: number, attemptId: number) =>
  [root, 'quiz', cmid, 'review', attemptId] as const

/**
 * `GET /me/campus-virtual/quizzes/{cmid}` (UX spec 06 §6.1): window, rules, where an attempt is
 * taken, the attempts and grades. Read again when the window comes back (the student may have taken
 * it on Campus Virtual meanwhile, §6.2 "Coming back").
 */
export function useCvQuiz(cmid: number, enabled = true) {
  return useQuery({
    queryKey: cvQuizKey(cmid),
    enabled,
    refetchOnWindowFocus: 'always',
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/quizzes/{cmid}', { params: { path: { cmid } }, signal }),
      ),
  })
}

/** A finished attempt's review (§6.3), as the quiz's review options allow. */
export function useCvQuizReview(cmid: number, attemptId: number | null) {
  return useQuery({
    queryKey: cvQuizReviewKey(cmid, attemptId ?? 0),
    enabled: attemptId !== null,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/review', {
          params: { path: { cmid, attemptId: attemptId ?? 0 } },
          signal,
        }),
      ),
  })
}

const attemptPath = { cmid: 0, attemptId: 0 }

/**
 * Starts an attempt, or continues the one in progress (`new` false). `confirm`: the student confirmed
 * a new one in the start dialog. Continuing never says it: when the attempt ended meanwhile (submitted
 * on another device), the API then refuses instead of starting another, which would count. A password
 * quiz sends its password; a wrong one is 422 `campus-virtual-quiz-password-wrong`.
 */
export async function startQuizAttempt(cmid: number, password: string | null, confirm: boolean) {
  return unwrap(
    await api.POST('/me/campus-virtual/quizzes/{cmid}/attempts', {
      params: { path: { cmid } },
      body: { password, confirm },
    }),
  )
}

/** A page of the attempt (free navigation reads any; sequential, the current one; none: where it is). */
export async function readQuizPage(
  cmid: number,
  attemptId: number,
  page?: number,
  signal?: AbortSignal,
) {
  return unwrap(
    await api.GET('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}', {
      params: { path: { ...attemptPath, cmid, attemptId }, query: { page } },
      signal,
    }),
  )
}

/** Autosave (§6.4): the answers of any page the student may see; the questions come back read again. The
 * last one starts as the page is being closed. */
export async function saveQuizAnswers(cmid: number, attemptId: number, answers: CvQuizAnswer[]) {
  const body = { answers }
  const save = (keepalive: boolean) =>
    api.PUT('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/answers', {
      params: { path: { cmid, attemptId } },
      body,
      keepalive,
    })
  return unwrap(await fromClosedPage(body, save))
}

/** Sequential quizzes: submit this page's answers and move to `page` (there's no coming back). */
export async function moveQuizForward(
  cmid: number,
  attemptId: number,
  page: number,
  answers: CvQuizAnswer[],
) {
  return unwrap(
    await api.POST('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/pages/{page}', {
      params: { path: { cmid, attemptId, page } },
      body: { answers },
    }),
  )
}

/** Interactive / immediate feedback: Check one question with its answer. */
export async function checkQuizQuestion(cmid: number, attemptId: number, answer: CvQuizAnswer) {
  return unwrap(
    await api.POST('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/check', {
      params: { path: { cmid, attemptId } },
      body: answer,
    }),
  )
}

/** Interactive with several tries: Try again on a checked question. */
export async function tryQuizQuestionAgain(
  cmid: number,
  attemptId: number,
  slot: number,
  sequenceCheck: number,
) {
  return unwrap(
    await api.POST('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/try-again', {
      params: { path: { cmid, attemptId } },
      body: { slot, sequenceCheck },
    }),
  )
}

/** Flag or unflag a question. */
export async function flagQuizQuestion(
  cmid: number,
  attemptId: number,
  slot: number,
  flagged: boolean,
) {
  return unwrap(
    await api.PUT('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/flags/{slot}', {
      params: { path: { cmid, attemptId, slot } },
      body: { flagged },
    }),
  )
}

/**
 * An essay's attachments: become exactly `keep` (its files' ids) and `files` (new), with its text.
 * Multipart: the fields, then one part per new file.
 */
export async function saveQuizAttachments(
  cmid: number,
  attemptId: number,
  slot: number,
  {
    sequenceCheck,
    text,
    typedAt,
    keep,
    files,
    signal,
  }: {
    sequenceCheck: number
    text?: string
    /** When `text` was typed. */
    typedAt?: string
    keep: string[]
    files: File[]
    signal?: AbortSignal
  },
) {
  const form = new FormData()
  form.append('sequenceCheck', String(sequenceCheck))
  if (text !== undefined) form.append('text', text)
  if (typedAt !== undefined) form.append('typedAt', typedAt)
  form.append('keep', JSON.stringify(keep))
  form.append('files', JSON.stringify(files.map((file) => ({ name: file.name, bytes: file.size }))))
  for (const file of files) form.append('file', file, file.name)
  return sendForm<CvQuizUpdate>(
    'PUT',
    `/me/campus-virtual/quizzes/${cmid}/attempts/${attemptId}/attachments/${slot}`,
    form,
    { signal },
  )
}

/** The summary before finishing: every question's state, unanswered and flagged counts. */
export async function readQuizSummary(cmid: number, attemptId: number) {
  return unwrap(
    await api.GET('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/summary', {
      params: { path: { cmid, attemptId } },
    }),
  )
}

/**
 * Finish (§6.4, after the two-step confirmation: `confirm`), or the timer ran out (`timeUp`): the
 * quiz's overdue rule decides. The quiz comes back read again.
 */
export async function finishQuizAttempt(
  cmid: number,
  attemptId: number,
  body: CvQuizFinishRequest,
) {
  const finish = (keepalive: boolean) =>
    api.POST('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/finish', {
      params: { path: { cmid, attemptId } },
      body,
      keepalive,
    })
  const finished = unwrap(await fromClosedPage(body, finish))
  queryClient.setQueryData(cvQuizKey(cmid), finished.quiz)
  void queryClient.invalidateQueries({ queryKey: [root, 'courseList'] })
  void queryClient.invalidateQueries({ queryKey: [root, 'deadlines'] })
  return finished
}

/** The quiz as Campus Virtual has it now, with how its attempts ended. */
export async function readQuiz(cmid: number) {
  const quiz = unwrap(
    await api.GET('/me/campus-virtual/quizzes/{cmid}', { params: { path: { cmid } } }),
  )
  queryClient.setQueryData(cvQuizKey(cmid), quiz)
  return quiz
}

/** The quiz read again after the attempt changed (started, saved, left). */
export function refreshQuiz(cmid: number) {
  void queryClient.invalidateQueries({ queryKey: cvQuizKey(cmid) })
}

/** A quiz problem's details (409/422 of the attempt's calls), when the API sent them. */
export function quizProblemOf(error: unknown): {
  type: string | null
  refusal: string | null
  slots: number[]
  /** The questions whose answers don't fit them. */
  unfit: number[]
  preventReasons: string[]
  /** When the attempt ends: with `campus-virtual-quiz-hand-in` and `timeNotUp`. */
  endsAt: string | null
  /** The files of the refused call have arrived all the same, and go in with the finish. */
  filesKept: boolean
} | null {
  if (!(error instanceof ApiError)) return null
  const body = (error.body ?? {}) as {
    refusal?: string
    slots?: number[]
    inputProblems?: { slot?: number }[]
    preventReasons?: string[]
    endsAt?: string
    filesKept?: boolean
  }
  return {
    type: error.type,
    refusal: body.refusal ?? null,
    slots: body.slots ?? [],
    unfit: (body.inputProblems ?? []).flatMap(({ slot }) => slot ?? []),
    preventReasons: body.preventReasons ?? [],
    endsAt: body.endsAt ?? null,
    filesKept: body.filesKept === true,
  }
}
