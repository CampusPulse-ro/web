/**
 * Moodle's answer, as the browser hands it to `/campus-virtual/callback#u=web+campuspulse://…`.
 * `captureRedirect()` runs first thing on page load (`main.tsx`, before the app renders): it takes
 * the answer out of the address (the history entry is replaced, so neither the address bar, a
 * reload nor Back shows it again), takes this tab's attempt, and checks one against the other.
 * The token then waits in this module's memory only until the callback page has sent it to the
 * API (`forgetToken`). Kept free of React and of the API client, so the entry chunk stays small.
 */
import { takeAttempt } from './attempt'
import { callbackPath, checkRedirect } from './launch'

export type Captured =
  /** A token for this tab's attempt, ready to go to the API. */
  | { kind: 'token'; token: string; returnTo: string }
  /** It was sent (or the page moved on): nothing to send any more. */
  | { kind: 'used'; returnTo: string }
  /** Not usable. `no-attempt`: this tab didn't start a connect (or it was too long ago);
   * `site-mismatch`: not the answer to this tab's connect; `malformed`: unreadable. */
  | {
      kind: 'refused'
      reason: 'no-attempt' | 'site-mismatch' | 'malformed'
      returnTo: string | null
    }
  /** The route was opened without an answer (typed in, reloaded). */
  | { kind: 'nothing' }

let captured: Captured = { kind: 'nothing' }

/** The answer in the address, from the fragment (where we register it) or the query. */
function answerIn(location: Location): string | null {
  for (const part of [location.hash, location.search]) {
    const value = new URLSearchParams(part.replace(/^[#?]/, '')).get('u')
    if (value) return value
  }
  return null
}

/** Takes Moodle's answer out of the address and checks it. Only acts on the callback route. */
export function captureRedirect(location: Location = window.location) {
  if (location.pathname !== callbackPath) return
  const answer = answerIn(location)
  if (location.hash || location.search) window.history.replaceState(null, '', callbackPath)
  if (answer === null) {
    captured = { kind: 'nothing' }
    return
  }
  const attempt = takeAttempt()
  if (!attempt) {
    captured = { kind: 'refused', reason: 'no-attempt', returnTo: null }
    return
  }
  const check = checkRedirect(answer, attempt.passport)
  captured = check.ok
    ? { kind: 'token', token: check.token, returnTo: attempt.returnTo }
    : {
        kind: 'refused',
        reason: check.reason === 'site-mismatch' ? 'site-mismatch' : 'malformed',
        returnTo: attempt.returnTo,
      }
}

/** What this page load captured (the same answer every time it's asked, until `forgetToken`). */
export function capturedRedirect(): Captured {
  return captured
}

/** The token went to the API, or the student left: it isn't kept a moment longer. */
export function forgetToken() {
  if (captured.kind === 'token') captured = { kind: 'used', returnTo: captured.returnTo }
}
