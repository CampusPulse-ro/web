/**
 * What a write that got no answer may have done, the phone app's rules (`mobile/src/api/once.ts`):
 * the API finishes a write that reached it, so it is looked for before it is called not sent, and
 * before it is sent again.
 */
import { ApiError } from './client'

/** When to look for a write that had no answer (ms, each after the look before it). */
export const LOOK_AFTER = [1500, 4000, 8000]
export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * A write that failed without the API saying what became of it: no answer at all, or a gateway's
 * (502, 503, 504: nginx gave up, the API restarted, Campus Virtual's own answer was lost). One that
 * never left, because the session couldn't be renewed, is not (`SessionUnavailableError`).
 */
export const mayHaveHappened = (error: unknown) =>
  error instanceof ApiError
    ? error.status >= 500
    : !(error instanceof Error && error.name === 'SessionUnavailableError')

/** Campus Virtual itself answered with an error: its words say why. It may be the answer to the read
 * after the write, so one look says whether the write was made. */
export const campusVirtualRefused = (error: unknown) =>
  error instanceof ApiError && error.type === 'campus-virtual-error'

/** Campus Virtual itself didn't take it. Anything else that stops a write (too many at once, a session
 * that couldn't be renewed) is ours to say, not its. */
export const campusVirtualSaidNo = (error: unknown) =>
  campusVirtualRefused(error) ||
  (error instanceof ApiError && error.type === 'campus-virtual-write-refused')

/**
 * Whether two texts say the same, whatever Moodle did to one's spaces, entities and smileys: is what
 * was sent there, after no answer came?
 */
export function sameWords(a: string, b: string): boolean {
  const words = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase()
  return a.trim() === b.trim() || (words(a) !== '' && words(a) === words(b))
}

/**
 * How a post went. `missing`: no answer, and it isn't there after about 14 s (it may still arrive, so
 * the next try looks first). `unknown`: no answer, and it couldn't be looked up. `earlier`: nothing
 * was sent, because the try before this one, with something else in it, has arrived after all.
 */
export type Posted<T> =
  { became: 'done'; result: T } | { became: 'missing' | 'unknown' | 'earlier' }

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
    if (!mayHaveHappened(error)) throw error
    const refused = campusVirtualRefused(error)
    if (!refused) unanswered.set(key, { what, find })
    let read = false
    for (const pause of refused ? [0] : LOOK_AFTER) {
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
    if (refused) throw error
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

/** Sends without an answer, by what they are for: how many there were before, and what went. */
const uncounted = new Map<string, { before: number; what: string }>()

/**
 * Sends something that can't be taken back and has no words to be found by (an entry, a response).
 * `count` reads how many of the student's own there are: right before it goes, never from a saved
 * copy, and again when no answer comes, where one more means that it arrived. After a send without
 * an answer the next one looks first, also when the student left and came back.
 */
export async function sendOnce(
  key: string,
  what: string,
  count: () => Promise<Counted>,
  post: () => Promise<unknown>,
): Promise<SentOnce> {
  const last = uncounted.get(key)
  let before: number
  try {
    const now = (await count()).count
    if (last && now > last.before) {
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
    if (!mayHaveHappened(error)) throw error
    const refused = campusVirtualRefused(error)
    uncounted.set(key, { before, what })
    let seen: Counted | null = null
    for (const pause of refused ? [0] : LOOK_AFTER) {
      await wait(pause)
      seen = await count().catch(() => null)
      if (seen && seen.count > before) {
        uncounted.delete(key)
        return 'done'
      }
    }
    if (refused) throw error
    return seen === null ? 'unknown' : seen.blind ? 'untold' : 'missing'
  }
}
