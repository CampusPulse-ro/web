/** Pieces of the code flows with no React or i18n in them (`uptAccount.ts` uses them). */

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

/** The masked address an API problem carries (`emailHint`: `s***@gmail.com`), or ''. */
export function emailHintOf(body: unknown): string {
  return typeof body === 'object' &&
    body !== null &&
    'emailHint' in body &&
    typeof body.emailHint === 'string'
    ? body.emailHint
    : ''
}

/** Whether a problem says the account has UPT linked (`uptLinked`, on `account-uses-another-email`). */
export function uptLinkedOf(body: unknown): boolean {
  return typeof body === 'object' && body !== null && 'uptLinked' in body && body.uptLinked === true
}

/** A wrong code a refused check names, and whether only new codes can help (`dead`). */
export interface WrongCode {
  field: 'code' | 'currentCode'
  /** Burned (too many tries) or expired (none left to match: expired, used, or never sent). */
  dead: boolean
}

/** Every wrong code of a refused change (`wrongCodes`: `[{ field, burned, expired }]`). */
export function wrongCodesOf(body: unknown): WrongCode[] {
  if (typeof body !== 'object' || body === null || !('wrongCodes' in body)) return []
  const list: unknown = body.wrongCodes
  if (!Array.isArray(list)) return []
  return list.flatMap((item: unknown): WrongCode[] => {
    if (typeof item !== 'object' || item === null || !('field' in item)) return []
    const { field } = item
    if (field !== 'code' && field !== 'currentCode') return []
    const burned = 'burned' in item && item.burned === true
    const expired = 'expired' in item && item.expired === true
    return [{ field, dead: burned || expired }]
  })
}
