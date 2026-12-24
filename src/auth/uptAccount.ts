/**
 * The API calls behind "Continue with UPT" (CampusPulse-ro/api#69). Every UPT sign-in maps to an
 * account; one the student unlinked from an account isn't linked again by itself
 * (`409 upt-previously-linked`): they choose to reconnect it to that account (a code goes to its
 * email) or to make a new account. Free of React and MSAL, so the flow can be checked on its own.
 */
import { ApiError, api, unwrap, type Me, type TokenResponse, type ProblemType } from '../api/client'
import type { Language } from '../i18n'
import { emailHintOf, sentCodeOf, type SentCode } from './codes'
import type { MicrosoftToken } from './msal'
import type { UptLink } from './types'

export type MicrosoftSignIn =
  | { kind: 'signedIn'; tokens: TokenResponse }
  /** Unlinked from an account before: ask whether to reconnect (to `emailHint`) or start anew. */
  | { kind: 'previouslyLinked'; emailHint: string }

export type ReconnectStart =
  | { kind: 'sent'; sent: SentCode; emailHint: string }
  /** Linked to an account now, or never unlinked: just sign in. */
  | { kind: 'nothingToReconnect' }

export type ReconnectVerify =
  { kind: 'signedIn'; tokens: TokenResponse } | { kind: 'nothingToReconnect' }

function isType(err: unknown, type: ProblemType): err is ApiError {
  return err instanceof ApiError && err.type === type
}

/** `POST /auth/microsoft`: our tokens for a UPT Entra access token, or the reconnect question. */
export async function signInWithMicrosoft(
  accessToken: string,
  createNew = false,
): Promise<MicrosoftSignIn> {
  try {
    const tokens = unwrap(await api.POST('/auth/microsoft', { body: { accessToken, createNew } }))
    return { kind: 'signedIn', tokens }
  } catch (err) {
    if (isType(err, 'upt-previously-linked')) {
      return { kind: 'previouslyLinked', emailHint: emailHintOf(err.body) }
    }
    throw err
  }
}

/** `POST /auth/microsoft/reconnect/start`: emails a code to the account the UPT account left. */
export async function startReconnect(
  accessToken: string,
  language: Language,
): Promise<ReconnectStart> {
  try {
    const sent = unwrap(
      await api.POST('/auth/microsoft/reconnect/start', { body: { accessToken, language } }),
    )
    return { kind: 'sent', sent: sentCodeOf(sent), emailHint: sent.emailHint }
  } catch (err) {
    if (isType(err, 'nothing-to-reconnect')) return { kind: 'nothingToReconnect' }
    throw err
  }
}

/** `POST /auth/microsoft/reconnect/verify`: signs in to that account with UPT linked again. */
export async function verifyReconnect(accessToken: string, code: string): Promise<ReconnectVerify> {
  try {
    const tokens = unwrap(
      await api.POST('/auth/microsoft/reconnect/verify', { body: { accessToken, code } }),
    )
    return { kind: 'signedIn', tokens }
  } catch (err) {
    if (isType(err, 'nothing-to-reconnect')) return { kind: 'nothingToReconnect' }
    throw err
  }
}

// What the reconnect-or-new dialog does with these (`UptChoiceDialog`). `nothing-to-reconnect`
// is never turned into a sign-in by itself: besides "linked again meanwhile", the API answers it
// when the old account was deleted, and a plain sign-in would then make a new account the
// student didn't choose. The dialog says so and lets them continue.

/** Reconnect: a code goes to the account's email (or there is nothing to reconnect any more). */
export async function reconnectCode(
  accessToken: string,
  language: Language,
): Promise<ReconnectStart> {
  return startReconnect(accessToken, language)
}

/** The code from that email: signed in to the account with UPT linked again. */
export async function reconnectWithCode(
  accessToken: string,
  code: string,
): Promise<ReconnectVerify> {
  return verifyReconnect(accessToken, code)
}

/** A plain UPT sign-in, chosen by the student after there was nothing to reconnect. */
export async function continueWithUpt(accessToken: string): Promise<TokenResponse> {
  const result = await signInWithMicrosoft(accessToken)
  if (result.kind === 'signedIn') return result.tokens
  throw new Error('The API asked to reconnect again')
}

/** Make a new account instead (UPT linked to it). */
export async function createNewAccount(accessToken: string): Promise<TokenResponse> {
  const result = await signInWithMicrosoft(accessToken, true)
  if (result.kind === 'signedIn') return result.tokens
  throw new Error('The API asked to reconnect after createNew')
}

// ── Linking a UPT account to the one signed in (api #263) ──

/** `POST /me/identities/upt-microsoft`: the account with UPT linked, or the link that waits for a code
 * from the account's email, so that nobody links theirs in a session left open. */
export async function linkMicrosoft(accessToken: string): Promise<Me | UptLink> {
  try {
    return unwrap(await api.POST('/me/identities/upt-microsoft', { body: { accessToken } }))
  } catch (err) {
    if (!isType(err, 'link-code-required')) throw err
    return { accessToken, emailHint: emailHintOf(err.body) }
  }
}

/** `POST …/link/start`: emails the code. None is needed any more: the account is linked then. */
export async function startLink(link: UptLink, language: Language) {
  try {
    const sent = unwrap(
      await api.POST('/me/identities/upt-microsoft/link/start', { body: { language } }),
    )
    return { kind: 'sent' as const, ...sent }
  } catch (err) {
    if (!isType(err, 'link-code-not-needed')) throw err
    const body = { accessToken: link.accessToken }
    const me = unwrap(await api.POST('/me/identities/upt-microsoft', { body }))
    return { kind: 'linked' as const, me }
  }
}

/** The code stays good, and is asked for again: Microsoft's window had to open once more, and was closed. */
export class MicrosoftAgainError extends Error {}

/**
 * `POST …/link/verify`: links with the code. Microsoft's answer from the first step works for about an
 * hour; after that its window opens once more (`signInAgain`; `link` then has the new one), and the code
 * stays good.
 */
export async function linkWithCode(
  link: UptLink,
  code: string,
  signInAgain: () => Promise<MicrosoftToken>,
): Promise<Me> {
  const verify = async () =>
    unwrap(
      await api.POST('/me/identities/upt-microsoft/link/verify', {
        body: { accessToken: link.accessToken, code },
      }),
    )
  try {
    return await verify()
  } catch (err) {
    if (!isType(err, 'microsoft-token-invalid')) throw err
    const again = await signInAgain()
    if (again.kind !== 'token') throw new MicrosoftAgainError()
    link.accessToken = again.accessToken
    return verify()
  }
}
