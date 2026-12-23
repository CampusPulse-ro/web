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
