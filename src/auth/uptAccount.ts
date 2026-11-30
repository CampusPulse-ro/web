/**
 * The API calls behind "Continue with UPT" (CampusPulse-ro/api#69). Every UPT sign-in maps to an
 * account; one the student unlinked from an account isn't linked again by itself
 * (`409 upt-previously-linked`): they choose to reconnect it to that account (a code goes to its
 * email) or to make a new account. Free of React and MSAL, so the flow can be checked on its own.
 */
import { ApiError, api, unwrap, type TokenResponse } from '../api/client'
import type { Language } from '../i18n'
import { sentCodeOf, type SentCode } from './codes'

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

/** The masked address in a `409 upt-previously-linked` (`s***@gmail.com`). */
function emailHintOf(body: unknown): string {
  return typeof body === 'object' &&
    body !== null &&
    'emailHint' in body &&
    typeof body.emailHint === 'string'
    ? body.emailHint
    : ''
}

function isType(err: unknown, type: string): err is ApiError {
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
