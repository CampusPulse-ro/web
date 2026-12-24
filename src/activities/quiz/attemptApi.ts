import { ApiError } from '../../api/client'
import { fateOf } from '../../api/once'
import {
  checkQuizQuestion,
  finishQuizAttempt,
  flagQuizQuestion,
  moveQuizForward,
  quizProblemOf,
  readQuiz,
  readQuizPage,
  readQuizSummary,
  saveQuizAnswers,
  saveQuizAttachments,
  tryQuizQuestionAgain,
  type CvQuizAnswer,
  type CvQuizAttemptInfo,
  type CvQuizFinish,
  type CvQuizFinishRequest,
} from '../../api/useCvQuizzes'

/** The calls of one attempt. */
export const attemptApi = (cmid: number, attemptId: number) => ({
  /** Without a page: the one the attempt is on. */
  readPage: (page?: number) => readQuizPage(cmid, attemptId, page),
  /** The quiz with its attempts: how one ended. */
  quiz: () => readQuiz(cmid),
  summary: () => readQuizSummary(cmid, attemptId),
  save: (answers: CvQuizAnswer[]) => saveQuizAnswers(cmid, attemptId, answers),
  next: (page: number, answers: CvQuizAnswer[]) => moveQuizForward(cmid, attemptId, page, answers),
  check: (answer: CvQuizAnswer) => checkQuizQuestion(cmid, attemptId, answer),
  tryAgain: (slot: number, sequenceCheck: number) =>
    tryQuizQuestionAgain(cmid, attemptId, slot, sequenceCheck),
  flag: (slot: number, flagged: boolean) => flagQuizQuestion(cmid, attemptId, slot, flagged),
  attach: (slot: number, change: Parameters<typeof saveQuizAttachments>[3]) =>
    saveQuizAttachments(cmid, attemptId, slot, change),
  finish: (body: CvQuizFinishRequest) => finishQuizAttempt(cmid, attemptId, body),
})
export type AttemptApi = ReturnType<typeof attemptApi>

/**
 * From this long before its end, an attempt is only handed in. Moodle ends one on the first read after
 * its time, without the last answers, but takes those with the finish for a minute more, as long as
 * nothing has read the attempt (measured: api #146). The API refuses every other call from then on
 * (`saysHandIn`); the app stops by itself, and has the answers ready.
 */
export const CLOSING_MS = 8000

/** The same calls, each made through `around`. */
export const through = (
  api: AttemptApi,
  around: (call: () => Promise<unknown>) => Promise<unknown>,
) =>
  Object.fromEntries(
    Object.keys(api).map((name) => [
      name,
      (...args: unknown[]) =>
        around(() =>
          (api[name as keyof AttemptApi] as (...args: unknown[]) => Promise<unknown>)(...args),
        ),
    ]),
  ) as AttemptApi

/* ── What a failure says ─────────────────────────────────────────────────────────────────── */

/** Not asked for: the attempt is about to end, and only handing it in may ask for it then. */
export class ClosingError extends Error {
  constructor() {
    super('The attempt is ending')
  }
}

/** Why the attempt can't take this now (finished, in its grace period…), if that is why it failed. */
export function refusalOf(error: unknown): string | null {
  return error instanceof ApiError ? (quizProblemOf(error)?.refusal ?? null) : null
}
export const isChanged = (error: unknown) =>
  quizProblemOf(error)?.type === 'campus-virtual-quiz-changed'
/** Refused because the attempt is about to end, or its time is up: it is to be handed in now, with every
 * answer that may not be saved. */
export const saysHandIn = (error: unknown) =>
  quizProblemOf(error)?.type === 'campus-virtual-quiz-hand-in'
/** When the attempt ends, by a refusal that says so (too early to hand in, or nothing else left). */
export const endSaidBy = (error: unknown) => quizProblemOf(error)?.endsAt ?? null
/** Refused because the attempt is over, or only its grace period is left. */
export const saysOver = (error: unknown) =>
  ['notInProgress', 'overdue'].includes(refusalOf(error) ?? '')
/** Nothing was written, by the API's word. After any other failure it may be there all the same. */
export const isRefused = (error: unknown) =>
  error instanceof ClosingError || fateOf(error) === 'not'
/** Refused for an answer itself: one that doesn't fit its question. */
export const isUnfit = (error: unknown) => error instanceof ApiError && error.status === 400
/** Campus Virtual asks the student to connect again before it takes anything. */
export const asksToConnect = (error: unknown) =>
  error instanceof ApiError && error.type === 'campus-virtual-reconnect'
/** Refused for what was asked, not for the moment (signed out, too many calls): the same again won't do. */
export const isUntakeable = (error: unknown) =>
  error instanceof ApiError && [400, 409, 422].includes(error.status) && !asksToConnect(error)
/** Our own session has ended: nothing goes until the student has signed in again. */
export const isSignedOut = (error: unknown) => error instanceof ApiError && error.status === 401
/** Asking again is pointless: the attempt is gone. */
export const isHopeless = (error: unknown) => error instanceof ApiError && error.status === 404

/* ── How it ended ────────────────────────────────────────────────────────────────────────── */

/** The questions whose last answers or files a finish didn't get in: all of them when it doesn't say (an
 * API from before #146). */
export const leftOutOf = ({ leftOut }: Partial<CvQuizFinish>, slots: number[]) => leftOut ?? slots

/** What the quiz does with an attempt whose time is up. */
export type EndRule = CvQuizAttemptInfo['overdue']

/**
 * With nothing left to hand in, another device may still bring its last answers: this one goes only this
 * long after the end, and a little more at random, so that two don't come at once (agreed for both apps).
 * Less where a late attempt doesn't count: there the whole attempt is at stake.
 */
export const othersFirst = (rule: EndRule | undefined) =>
  rule === 'autoAbandon' ? 3000 + Math.random() * 1000 : 10_000 + Math.random() * 4000

/** Longer after the end than this, there is no time left to ask whether the attempt got more. */
export const ASK_UNTIL_MS = 45_000
/** How long after an end Moodle takes the last answers, and a grace period's Submit. */
export const TAKES_FOR_MS = 60_000

/* ── The clock ───────────────────────────────────────────────────────────────────────────── */

/**
 * The server's clock against this device's: what to add to `Date.now()`. An answer tells the server's
 * time at some moment between the question and its arrival, so one that took long would show more time
 * left than there is: the most that any answer proves counts. More than the last one allows means that
 * the device's own clock was changed.
 */
export function offsetAfter(
  known: number,
  serverTime: string,
  askedAt = -Infinity,
  now = Date.now(),
) {
  const at = Date.parse(serverTime)
  return Math.min(Math.max(known, at - now), at - askedAt)
}
