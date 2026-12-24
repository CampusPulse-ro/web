import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import { useDateTimeFormat } from '../i18n/format'
import { emailHintOf, uptLinkedOf } from './codes'
import { isUnreachable } from './problems'
import { MicrosoftAgainError } from './uptAccount'

export { looksLikeEmail, sentCodeOf, type SentCode } from './codes'

/** Where a refusal is shown: under the field it concerns, or above the form. */
export interface Refusal {
  field: 'email' | 'code' | 'currentCode' | null
  message: string
}

/**
 * Until when to wait after a 429 (`Retry-After`), as a time (with the day when it's hours away,
 * as for the daily code limit), or null when the answer didn't say.
 */
export function useRetryAfter() {
  const format = useDateTimeFormat()
  return (err: unknown): string | null => {
    if (!(err instanceof ApiError) || !err.retryAt || !err.retryAfterSeconds) return null
    return err.retryAfterSeconds > 12 * 3600
      ? format.dateTime(err.retryAt)
      : format.time(err.retryAt)
  }
}

/** A 429's sentence with its wait, for any call (`rate-limited` or `too-many-codes`). */
export function useWaitMessage() {
  const { t } = useTranslation()
  const retryAfter = useRetryAfter()
  return (err: unknown): string | null => {
    if (!(err instanceof ApiError) || err.status !== 429) return null
    const time = retryAfter(err)
    if (err.type === 'too-many-codes') {
      return time
        ? t('signIn.email.errors.tooManyCodesUntil', { time })
        : t('signIn.email.errors.tooManyCodes')
    }
    return time ? t('problems.rateLimitedUntil', { time }) : t('signIn.problems.rate-limited')
  }
}

/**
 * The sentence for a refused email or code step (sign in, reconnect UPT, add an email), and the
 * field it belongs under. Branches on the API's problem `type`.
 */
export function useCodeRefusal() {
  const { t } = useTranslation()
  const waitMessage = useWaitMessage()
  const retryAfter = useRetryAfter()
  return (err: unknown): Refusal => {
    // In these flows a `rate-limited` 429 is the per-network limit on emailing codes.
    if (err instanceof ApiError && err.status === 429 && err.type !== 'too-many-codes') {
      const time = retryAfter(err)
      return {
        field: null,
        message: time
          ? t('signIn.email.errors.rateLimitedUntil', { time })
          : t('signIn.problems.rate-limited'),
      }
    }
    const wait = waitMessage(err)
    if (wait) return { field: null, message: wait }
    if (err instanceof ApiError) {
      switch (err.type) {
        case 'invalid-email':
          return { field: 'email', message: t('signIn.email.errors.invalidEmail') }
        case 'email-unchanged':
          return { field: 'email', message: t('signIn.email.errors.emailUnchanged') }
        case 'email-changed':
          return { field: null, message: t('signIn.email.errors.emailChanged') }
        case 'no-email':
          return { field: null, message: t('signIn.email.errors.noEmail') }
        case 'current-code-required':
          return { field: null, message: t('signIn.email.errors.currentCodeRequired') }
        case 'account-uses-another-email':
          return {
            field: null,
            // "Or Continue with UPT" only when that gets back in: the account has UPT linked.
            message: uptLinkedOf(err.body)
              ? t('signIn.email.errors.accountUsesAnotherEmailOrUpt', {
                  email: emailHintOf(err.body),
                })
              : t('signIn.email.errors.accountUsesAnotherEmail', { email: emailHintOf(err.body) }),
          }
        case 'email-in-use':
          return { field: 'email', message: t('signIn.email.errors.emailInUse') }
        case 'invalid-code':
          return { field: 'code', message: t('signIn.email.errors.invalidCode') }
        case 'code-burned':
          return { field: 'code', message: t('signIn.email.errors.codeBurned') }
        case 'email-unavailable':
          return { field: null, message: t('signIn.email.errors.emailUnavailable') }
        case 'email-already-verified':
          return { field: null, message: t('signIn.email.errors.emailAlreadyVerified') }
        case 'sign-in-unavailable':
          return { field: null, message: t('signIn.problems.sign-in-unavailable') }
        case 'microsoft-token-invalid':
          return { field: null, message: t('signIn.problems.microsoft-token-expired') }
        case 'already-linked':
          return { field: null, message: t('signIn.reconnect.alreadyLinked') }
      }
    }
    if (err instanceof MicrosoftAgainError)
      return { field: null, message: t('account.upt.signInAgain') }
    if (isUnreachable(err)) return { field: null, message: t('signIn.problems.unreachable') }
    return { field: null, message: t('signIn.problems.unknown') }
  }
}
