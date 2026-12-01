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

/** The code fields a refused check names (`wrongCodes`: `["code", "currentCode"]`). */
export function wrongCodesOf(body: unknown): ('code' | 'currentCode')[] {
  if (typeof body !== 'object' || body === null || !('wrongCodes' in body)) return []
  const list = body.wrongCodes
  return Array.isArray(list)
    ? list.filter(
        (item): item is 'code' | 'currentCode' => item === 'code' || item === 'currentCode',
      )
    : []
}
