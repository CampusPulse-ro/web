import type { Me } from '../api/client'
import type { UptIntent } from './msal'
import type { SessionState, SignedOutReason } from './session'

/** What can go wrong when signing in or linking, each with its own sentence on screen. */
export type AuthProblemCode =
  | 'identity-in-use'
  | 'already-linked'
  | 'microsoft-token-invalid'
  | 'microsoft-unavailable'
  | 'sign-in-unavailable'
  | 'rate-limited'
  | 'unreachable'
  | 'microsoft-timeout'
  | 'microsoft-error'
  | 'unknown'

export interface AuthProblem {
  code: AuthProblemCode
  /** Microsoft's own message, for `microsoft-error`. */
  detail?: string
  /** For `rate-limited`: when to try again (from `Retry-After`), in ms since the epoch, and
   * whether that's hours away (then the day is shown too). */
  retryAt?: number
  retryIsHoursAway?: boolean
}

/**
 * "Continue with UPT" found a UPT account the student unlinked from a CampusPulse account
 * (`409 upt-previously-linked`): reconnect it to that account (a code goes to `emailHint`), or
 * make a new account. The Microsoft token stays in memory only while this is open.
 */
export interface UptChoice {
  accessToken: string
  emailHint: string
}

/**
 * Linking a UPT account that waits for a code from the account's email (`409 link-code-required`; it
 * goes to `emailHint`). The Microsoft token stays in memory only while this is open.
 */
export interface UptLink {
  accessToken: string
  emailHint: string
}

/** How the last UPT sign-in or link ended: `problem` is null when it worked. */
export interface UptOutcome {
  intent: UptIntent
  problem: AuthProblem | null
}

export interface AuthContextValue {
  status: SessionState['status']
  /** Signed in, or showing this browser's saved copy of the account while its session resumes or
   * the API can't be reached (`status` says which). */
  isAuthenticated: boolean
  /** Resuming a stored session, or finishing a Microsoft redirect. */
  isLoading: boolean
  user: Me | null
  signedOutReason: SignedOutReason | null
  /** Our API is finishing a UPT sign-in or link (or the page is on its way to Microsoft). */
  uptBusy: boolean
  /** The Microsoft window is open for this; starting again replaces it. */
  uptWaiting: UptIntent | null
  uptOutcome: UptOutcome | null
  /** The reconnect-or-new question after "Continue with UPT", while it's open. */
  uptChoice: UptChoice | null
  closeUptChoice: () => void
  /** The link that waits for a code, while its dialog is open. */
  uptLink: UptLink | null
  /** That link is over: given up, linked (`me`: the account now), or refused (`error`). */
  endUptLink: (error?: unknown, me?: Me) => void
  signInWithUpt: () => Promise<void>
  linkUpt: () => Promise<void>
  signOut: () => Promise<void>
  /** Try again to resume a stored session the API couldn't be reached for. */
  retryResume: () => void
  clearUptOutcome: () => void
  clearSignedOutReason: () => void
}
