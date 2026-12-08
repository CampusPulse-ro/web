import { ApiError, type ProblemType } from '../api/client'
import { msalErrorCode } from './msal'
import { SessionUnavailableError } from './session'
import type { AuthProblem, AuthProblemCode } from './types'

/** The API's problem types a UPT sign-in or link can end in (each checked against the contract). */
const apiTypes: readonly (AuthProblemCode & ProblemType)[] = [
  'identity-in-use',
  'already-linked',
  'microsoft-token-invalid',
  'microsoft-unavailable',
  'sign-in-unavailable',
]

/** True when the request never got an answer: offline, the API down, or the 8 s timeout. */
export function isUnreachable(err: unknown): boolean {
  return (
    err instanceof TypeError ||
    err instanceof SessionUnavailableError ||
    (err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError'))
  )
}

/** Which sentence to show for a failed UPT sign-in or link. */
export function authProblem(err: unknown): AuthProblem {
  if (err instanceof ApiError) {
    const code = apiTypes.find((type) => type === err.type)
    if (code) return { code }
    if (err.status === 429) {
      return {
        code: 'rate-limited',
        retryAt: err.retryAt ?? undefined,
        retryIsHoursAway: (err.retryAfterSeconds ?? 0) > 12 * 3600,
      }
    }
    return { code: 'unknown' }
  }
  if (isUnreachable(err)) return { code: 'unreachable' }
  const msalCode = msalErrorCode(err)
  if (msalCode === 'timed_out') return { code: 'microsoft-timeout' }
  if (msalCode !== null && err instanceof Error)
    return { code: 'microsoft-error', detail: err.message }
  return { code: 'unknown' }
}
