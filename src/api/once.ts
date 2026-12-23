/**
 * What a write that got no answer may have done, the phone app's rules (`mobile/src/api/once.ts`):
 * the API finishes a write that reached it, so it is looked for before it is called not sent, and
 * before it is sent again.
 */
import { ApiError, unwrap } from './client'

/** When to look for a write that had no answer (ms, each after the look before it). */
export const LOOK_AFTER = [1500, 4000, 8000]
export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * What a write that failed did on Campus Virtual, by the API's word (api #176):
 * - `made`: it was made, and only reading the page again failed. It is done, and never sent again.
 * - `unknown`: nobody knows. No answer at all, a gateway's (nginx gave up, the API restarted), or
 *   Campus Virtual didn't answer the write (`mayBeWritten`): look before it is said or sent again.
 * - `not`: nothing was written. So also when the request never left, because the session couldn't be
 *   renewed (`SessionUnavailableError`).
 */
export function fateOf(error: unknown): 'made' | 'unknown' | 'not' {
  if (!(error instanceof ApiError))
    return error instanceof Error && error.name === 'SessionUnavailableError' ? 'not' : 'unknown'
  const { status, type, body } = error
  if (type === 'campus-virtual-written') return 'made'
  // On any problem: this request was refused, but a try of it before went in.
  if ((body as { mayBeWritten?: unknown } | null)?.mayBeWritten === true) return 'unknown'
  if (status < 500 || type?.startsWith('campus-virtual-')) return 'not'
  // The API's own time limit (nginx's has no problem in it).
  return status === 504 && type !== null ? 'not' : 'unknown'
}

export const mayHaveHappened = (error: unknown) => fateOf(error) === 'unknown'

/** The answer of a write, which is the page as it is after it. Null: the write was made, but the page
 * couldn't be read again, and `reload` loads it. */
export function afterWrite<T>(
  result: { data?: T; error?: unknown; response: Response },
  reload: () => void,
): T | null {
  try {
    return unwrap(result)
  } catch (error) {
    if (fateOf(error) !== 'made') throw error
    reload()
    return null
  }
}

/** Campus Virtual itself didn't take it. Anything else that stops a write (too many at once, a session
 * that couldn't be renewed) is ours to say, not its. */
export const campusVirtualSaidNo = (error: unknown) =>
  error instanceof ApiError &&
  (error.type === 'campus-virtual-error' || error.type === 'campus-virtual-write-refused')

/**
 * Whether two texts say the same, whatever Moodle did to one's spaces, entities and smileys: is what
 * was sent there, after no answer came?
 */
export function sameWords(a: string, b: string): boolean {
  const words = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase()
  return a.trim() === b.trim() || (words(a) !== '' && words(a) === words(b))
}

/**
 * How a post went. `done` without a result: it was made, but the page couldn't be read again and has to
 * be loaded. `missing`: no answer, and it isn't there after about 14 s (it may still arrive, so
 * the next try looks first). `unknown`: no answer, and it couldn't be looked up. `earlier`: nothing
 * was sent, because the try before this one, with something else in it, has arrived after all.
 */
export type Posted<T> =
  { became: 'done'; result: T | null } | { became: 'missing' | 'unknown' | 'earlier' }

/** Posts without an answer, by what they are for: what went, and how to find it. */
const unanswered = new Map<string, { what: string; find: () => Promise<unknown> }>()

/**
 * Posts something that must never be there twice. `find` looks for this very post on Campus Virtual
 * (null: it isn't there) after a request without an answer, and again before the next one for the
 * same `key`, also when the student left and came back. `what` is what is being posted, to tell a
 * second try from something new. A refusal is thrown.
 */
export async function postOnce<T>(
  key: string,
  what: string,
  post: () => Promise<T>,
  find: () => Promise<T | null>,
): Promise<Posted<T>> {
  const last = unanswered.get(key)
  if (last) {
    let late: T | null
    try {
      late = (await last.find()) as T | null
    } catch {
      return { became: 'unknown' }
    }
    unanswered.delete(key)
    if (late !== null)
      return last.what === what ? { became: 'done', result: late } : { became: 'earlier' }
  }
  try {
    return { became: 'done', result: await post() }
  } catch (error) {
    const fate = fateOf(error)
    if (fate === 'not') throw error
    if (fate === 'unknown') unanswered.set(key, { what, find })
    let read = false
    for (const pause of fate === 'made' ? [0] : LOOK_AFTER) {
      await wait(pause)
      try {
        const found = await find()
        if (found !== null) {
          unanswered.delete(key)
          return { became: 'done', result: found }
        }
        read = true
      } catch {
        read = false
      }
    }
    if (fate === 'made') return { became: 'done', result: null }
    // It said no, and what may have been made before isn't there: its reason counts.
    if (read && error instanceof ApiError && error.status < 500) throw error
    return { became: read ? 'missing' : 'unknown' }
  }
}

/** How many of the student's own Campus Virtual has. */
export interface Counted {
  count: number
  /** One more wouldn't show in `count` (anonymous answers, ones it doesn't list). */
  blind?: boolean
}

/**
 * How something that can only be counted went: as `Posted`, and `untold` (no answer, and Campus
 * Virtual doesn't show whether it is there: only the student can decide to send it again) or
 * `unread` (nothing was sent, because what is there now couldn't be read).
 */
export type SentOnce = Posted<unknown>['became'] | 'untold' | 'unread'

/** Whether a send arrived, from what was there before it and what is there now (null: Campus Virtual
 * doesn't show it). */
export type Arrived<S> = (before: S, now: S) => boolean | null
const oneMore: Arrived<Counted> = (before, now) =>
  now.count > before.count ? true : now.blind ? null : false

/** Sends without an answer, by what they are for: what was there before, and what went. */
const uncounted = new Map<string, { before: unknown; what: string }>()

/**
 * Sends something that can't be taken back and has no words to be found by (an entry, a response).
 * `count` reads how many of the student's own there are: right before it goes, never from a saved
 * copy, and again when no answer comes, where one more means that it arrived. After a send without
 * an answer the next one looks first, also when the student left and came back.
 */
export const sendOnce = (
  key: string,
  what: string,
  count: () => Promise<Counted>,
  post: () => Promise<unknown>,
) => sendAndLook(key, what, count, post, oneMore)

/** The same for something that Campus Virtual shows in another way: `look` reads it, and `arrived`
 * says whether what was sent is there. */
export async function sendAndLook<S>(
  key: string,
  what: string,
  look: () => Promise<S>,
  post: () => Promise<unknown>,
  arrived: Arrived<S>,
): Promise<SentOnce> {
  const last = uncounted.get(key)
  let before: S
  try {
    const now = await look()
    if (last && arrived(last.before as S, now)) {
      uncounted.delete(key)
      return last.what === what ? 'done' : 'earlier'
    }
    before = now
  } catch {
    return last ? 'unknown' : 'unread'
  }
  try {
    await post()
    uncounted.delete(key)
    return 'done'
  } catch (error) {
    const fate = fateOf(error)
    if (fate === 'not') throw error
    if (fate === 'made') {
      uncounted.delete(key)
      return 'done'
    }
    uncounted.set(key, { before, what })
    let there: boolean | null | undefined
    for (const pause of LOOK_AFTER) {
      await wait(pause)
      there = await look().then(
        (now) => arrived(before, now),
        () => undefined,
      )
      if (there) {
        uncounted.delete(key)
        return 'done'
      }
    }
    if (there === false && error instanceof ApiError && error.status < 500) throw error
    return there === undefined ? 'unknown' : there === null ? 'untold' : 'missing'
  }
}
