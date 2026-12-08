/**
 * Why a Campus Virtual connect didn't happen, kept for Profile to say (#133): a refusal never
 * holds the student on a page of its own (they may have just signed in), the callback page puts
 * it here and takes them to Profile, which shows it with the way forward. Memory only: it is about
 * this page load's connect.
 */
import { useSyncExternalStore } from 'react'
import { ApiError, type CampusVirtualStatus, type ProblemDetails } from '../api/client'
import { connectCampusVirtual } from '../api/useCampusVirtual'
import { isUnreachable } from '../auth/problems'

/** Why the connect didn't happen, each with its own message and way forward. */
export type ConnectProblemKind =
  | 'needs-upt'
  | 'wrong-account'
  | 'token-invalid'
  | 'malformed'
  | 'site-mismatch'
  | 'no-attempt'
  | 'unavailable'
  | 'moodle-error'
  | 'unreachable'
  | 'not-configured'
  | 'rate-limited'
  | 'unknown'

export interface ConnectProblem {
  problem: ConnectProblemKind
  /** Campus Virtual's own words, for `moodle-error`. */
  detail: string | null
  /** For `rate-limited`. */
  retryAt: number | null
  /** Where the connect started (Connect again comes back there). */
  returnTo: string
}

/** Problems a second try with the same token can get past (it's still valid on Campus Virtual). */
export const retryable: ReadonlySet<ConnectProblemKind> = new Set<ConnectProblemKind>([
  'unavailable',
  'moodle-error',
  'unreachable',
  'unknown',
])

export function problemOf(err: unknown): Omit<ConnectProblem, 'returnTo'> {
  const detail =
    err instanceof ApiError ? ((err.body as ProblemDetails | null)?.detail ?? null) : null
  const retryAt = err instanceof ApiError ? err.retryAt : null
  return { problem: kindOf(err), detail, retryAt }
}

function kindOf(err: unknown): ConnectProblemKind {
  if (err instanceof ApiError) {
    switch (err.type) {
      case 'campus-virtual-needs-upt':
        return 'needs-upt'
      case 'campus-virtual-wrong-account':
        return 'wrong-account'
      case 'campus-virtual-token-invalid':
        return 'token-invalid'
      case 'campus-virtual-unavailable':
        return 'unavailable'
      case 'campus-virtual-error':
        return 'moodle-error'
      case 'campus-virtual-not-configured':
        return 'not-configured'
    }
    return err.status === 429 ? 'rate-limited' : 'unknown'
  }
  return isUnreachable(err) ? 'unreachable' : 'unknown'
}

/** One request per token, also when React runs an effect twice (development). */
let sending: { token: string; request: Promise<CampusVirtualStatus> } | null = null

/** Sends Campus Virtual's token to the API (`PUT /me/campus-virtual`). */
export function sendToken(token: string): Promise<CampusVirtualStatus> {
  if (sending?.token !== token) {
    const request = connectCampusVirtual(token).finally(() => {
      if (sending?.request === request) sending = null
    })
    sending = { token, request }
  }
  return sending.request
}

let current: ConnectProblem | null = null
const listeners = new Set<() => void>()

function set(value: ConnectProblem | null) {
  current = value
  for (const listener of listeners) listener()
}

/** A connect was refused: Profile says why. */
export function reportConnectProblem(problem: ConnectProblem) {
  set(problem)
}

/** Read, acted on, or a new connect started. */
export function clearConnectProblem() {
  if (current !== null) set(null)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The refused connect Profile should tell about, or null. */
export function useConnectProblem(): ConnectProblem | null {
  return useSyncExternalStore(subscribe, () => current)
}
