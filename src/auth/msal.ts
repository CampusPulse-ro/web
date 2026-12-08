import type {
  AuthenticationResult,
  Configuration,
  PublicClientApplication,
} from '@azure/msal-browser'
import { entraAuthority, entraClientId, loginRequest } from './config'

/*
 * MSAL is only loaded when a Microsoft step can happen (it's a fifth of the app's startup code
 * otherwise): ahead of a click where one is offered (`prepareMicrosoft`, when signed out or while
 * UPT isn't linked), when a step starts, or at startup when a redirect sign-in is coming back.
 */

export const msalConfig: Configuration = {
  auth: {
    clientId: entraClientId,
    authority: entraAuthority,
    // Microsoft sends every answer (popup, redirect, silent iframe) back to the site root;
    // `main.tsx` hands it to MSAL's redirect bridge before the app starts (see `bridge.ts`).
    redirectUri: typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173',
    postLogoutRedirectUri:
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173',
  },
  cache: {
    // Per tab, and cleared right after use: the Microsoft token is only handed to the API once.
    cacheLocation: 'sessionStorage',
  },
  system: {
    // How long a popup sign-in may take before MSAL gives up (its default is one minute, less
    // than a password plus an Authenticator prompt can take). A closed window doesn't need the
    // time-out: starting again replaces it (`microsoftAccessToken`).
    popupBridgeTimeout: 15 * 60_000,
  },
}

let loading: Promise<PublicClientApplication> | null = null

/** MSAL, loaded and initialized once (a failed load is tried again next time). */
function msal(): Promise<PublicClientApplication> {
  loading ??= import('@azure/msal-browser')
    .then(async ({ PublicClientApplication }) => {
      const instance = new PublicClientApplication(msalConfig)
      await instance.initialize()
      return instance
    })
    .catch((error: unknown) => {
      loading = null
      throw error
    })
  return loading
}

/** Loads MSAL ahead of a click that may need it, when the browser has a moment. */
export function prepareMicrosoft() {
  const go = () => void msal().catch(() => undefined)
  // Safari has no requestIdleCallback.
  if (typeof window.requestIdleCallback === 'function')
    window.requestIdleCallback(go, { timeout: 4000 })
  else setTimeout(go, 1500)
}

/**
 * What a Microsoft sign-in is for. It travels as MSAL's `state`, so a redirect sign-in (the
 * fallback when the popup is blocked) knows on its way back what to finish.
 */
export type UptIntent = 'sign-in' | 'link'

/** How the page load ended for a redirect sign-in: its result, its error, or neither. */
export interface RedirectOutcome {
  intent: UptIntent
  result: AuthenticationResult | null
  error: unknown
}

function intentOf(state: string | null | undefined): UptIntent | null {
  return state === 'link' || state === 'sign-in' ? state : null
}

/** Set before a redirect starts, so a failed one (no result, so no state) still knows its intent. */
const redirectIntentKey = 'campuspulse.uptRedirectIntent'

function takeRedirectIntent(): UptIntent | null {
  try {
    const value = sessionStorage.getItem(redirectIntentKey)
    sessionStorage.removeItem(redirectIntentKey)
    return intentOf(value)
  } catch {
    return null
  }
}

/** Whether this page load is a redirect sign-in coming back (it was marked before leaving). */
export function redirectPending(): boolean {
  try {
    return sessionStorage.getItem(redirectIntentKey) !== null
  } catch {
    return false
  }
}

let outcome: Promise<RedirectOutcome | null> | null = null

/**
 * A redirect sign-in is finished by `handleRedirectPromise` on the page Microsoft sends back to
 * (MSAL loads only then). A failed one (consent refused, an AADSTS error) is kept, not swallowed,
 * so the screen can say why. Nothing pending: null at once.
 */
export function redirectOutcome(): Promise<RedirectOutcome | null> {
  outcome ??= !redirectPending()
    ? Promise.resolve(null)
    : msal()
        .then((instance) => instance.handleRedirectPromise())
        .then(
          (result) => {
            const stored = takeRedirectIntent()
            if (!result) return null
            return { intent: intentOf(result.state) ?? stored ?? 'sign-in', result, error: null }
          },
          (error: unknown) => {
            const stored = takeRedirectIntent()
            return { intent: stored ?? 'sign-in', result: null, error }
          },
        )
  return outcome
}

/** MSAL's errors by their shape (its classes aren't loaded until a Microsoft step runs). */
export function msalErrorCode(err: unknown): string | null {
  const code = (err as { errorCode?: unknown } | null)?.errorCode
  return err instanceof Error && typeof code === 'string' ? code : null
}

export function isPopupBlocked(err: unknown): boolean {
  const code = msalErrorCode(err)
  return code === 'popup_window_error' || code === 'empty_window_error'
}

/**
 * The student cancelled, or opened a new Microsoft window: MSAL v5 can't see a popup being closed
 * (it waits for the answer on a BroadcastChannel), and a newer attempt cancels the older one's
 * wait. A wait that runs out (`timed_out`, after `popupBridgeTimeout`) is not a cancel: it says so.
 */
export function isCancelled(err: unknown): boolean {
  return [
    'user_cancelled',
    'user_cancelled_interaction',
    'interaction_in_progress_cancelled',
  ].includes(msalErrorCode(err) ?? '')
}

/** The outcome of asking Microsoft for a UPT access token. */
export type MicrosoftToken =
  | { kind: 'token'; accessToken: string }
  | { kind: 'cancelled' }
  /** The popup was blocked, so the page is on its way to Microsoft; it comes back to finish. */
  | { kind: 'redirecting' }

/**
 * Signs in with Microsoft (UPT's tenant) in a popup and returns the access token for our API.
 * Always lets the student pick the account. When the popup is blocked, starts a redirect instead.
 * Throws MSAL's error for anything else (consent refused, an AADSTS error).
 *
 * Calling it again while a popup is still open replaces that attempt (the older call then
 * resolves `cancelled`): MSAL can't tell that a popup was closed, so the student's way out of a
 * closed one is to start again. The app runs one Microsoft step at a time, which is what
 * `overrideInteractionInProgress` needs to be safe.
 */
export async function microsoftAccessToken(intent: UptIntent): Promise<MicrosoftToken> {
  await redirectOutcome()
  const instance = await msal()
  const request = { ...loginRequest, prompt: 'select_account', state: intent }
  try {
    const result = await instance.loginPopup({
      ...request,
      overrideInteractionInProgress: true,
    })
    return { kind: 'token', accessToken: result.accessToken }
  } catch (err) {
    if (isCancelled(err)) return { kind: 'cancelled' }
    if (!isPopupBlocked(err)) throw err
  }
  try {
    sessionStorage.setItem(redirectIntentKey, intent)
  } catch {
    // Storage blocked: a failed redirect is then reported as a sign-in.
  }
  await instance.loginRedirect(request)
  return { kind: 'redirecting' }
}

/**
 * Forgets the Microsoft account in this tab (the Microsoft session itself stays, so the student
 * isn't signed out of Outlook, Teams and every other UPT app). Called right after each token is
 * handed to the API: from then on only our own tokens are used.
 */
export async function forgetMicrosoft(): Promise<void> {
  // Never loaded in this tab: nothing of Microsoft's is here.
  if (!loading) return
  try {
    await redirectOutcome()
    const instance = await loading
    await instance.clearCache()
    instance.setActiveAccount(null)
  } catch {
    // Nothing to forget, or storage blocked.
  }
}
