/** Pieces of the code flows with no React or i18n in them (`uptAccount.ts` uses them). */

import type {
  AccountUsesAnotherEmailProblem,
  EmailHintProblem,
  WrongCode,
  WrongCodesProblem,
} from '../api/client'

/** A plain address like name@example.com; the API checks it properly. */
export function looksLikeEmail(text: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)
}

/** When the code that was sent stops working, and when another may be asked for. */
export interface SentCode {
  expiresAt: number
  resendAt: number
}

/** `SentCode` from the API's answer (`expiresInSeconds`, `resendAfterSeconds`). */
export function sentCodeOf(sent: {
  expiresInSeconds: number
  resendAfterSeconds: number
}): SentCode {
  const at = Date.now()
  return {
    expiresAt: at + sent.expiresInSeconds * 1000,
    resendAt: at + sent.resendAfterSeconds * 1000,
  }
}

// The bodies below are the contract's shapes, read defensively: an `ApiError` body is whatever
// came back (an older API, a proxy's HTML), so a missing or odd field reads as absent.

/** The masked address of `upt-previously-linked` / `account-uses-another-email`, or ''. */
export function emailHintOf(body: unknown): string {
  const hint = (body as Partial<EmailHintProblem> | null)?.emailHint
  return typeof hint === 'string' ? hint : ''
}

/** Whether `account-uses-another-email` says the account has UPT linked. */
export function uptLinkedOf(body: unknown): boolean {
  return (body as Partial<AccountUsesAnotherEmailProblem> | null)?.uptLinked === true
}

/** Every wrong code of a refused change (`WrongCodesProblem.wrongCodes`); a missing flag is false. */
export function wrongCodesOf(body: unknown): WrongCode[] {
  const list: unknown = (body as Partial<WrongCodesProblem> | null)?.wrongCodes
  if (!Array.isArray(list)) return []
  return list.flatMap((item: unknown): WrongCode[] => {
    const code = item as Partial<WrongCode> | null
    if (code?.field !== 'code' && code?.field !== 'currentCode') return []
    return [{ field: code.field, burned: code.burned === true, expired: code.expired === true }]
  })
}

/** Burned (5 wrong tries) or expired (nothing left to match): only new codes help. */
export function isDead(code: WrongCode): boolean {
  return code.burned || code.expired
}
