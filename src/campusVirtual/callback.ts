/**
 * Moodle's answer, as the browser hands it to `/campus-virtual/callback#u=web+campuspulse://…`. A
 * worker takes it on the way (`answerWorker.ts`) and gives it to the page that asked (`takeAnswer`), or
 * keeps it for the page it opens (`keptPath`). Only where there is no worker does the page open with it.
 * `captureRedirect()` runs first thing on page load (`main.tsx`, before the app renders): it takes
 * the answer out of the address (the history entry is replaced, so neither the address bar, a
 * reload nor Back shows it again), takes this tab's attempt, and checks one against the other.
 * The token then waits in this module's memory only until the callback page has sent it to the
 * API (`forgetToken`). Kept free of React and of the API client, so the entry chunk stays small.
 */
import { dropAttempt, pendingAttempt, takeAttempt } from './attempt'
import { callbackPath, checkRedirect, keptPath } from './launch'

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
function answerIn(location: Pick<Location, 'hash' | 'search'>): string | null {
  for (const part of [location.hash, location.search]) {
    const value = new URLSearchParams(part.replace(/^[#?]/, '')).get('u')
    if (value) return value
  }
  return null
}

/** The answer the worker keeps for this page, given once. */
async function keptAnswer(): Promise<string | null> {
  const registration = await navigator.serviceWorker?.getRegistration(callbackPath)
  const worker = registration?.active
  if (!worker) return null
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = ({ data }: MessageEvent<string | null>) => resolve(data)
    setTimeout(resolve, 2000, null)
    worker.postMessage('kept', [port2])
  })
}

/** The answer to what this page asked, while it was still there: taken, once. False: it isn't. */
export function takeAnswer(hash: string): boolean {
  const answer = answerIn({ hash, search: '' })
  const attempt = pendingAttempt()
  if (answer === null || !attempt) return false
  const check = checkRedirect(answer, attempt.passport)
  if (!check.ok) return false
  dropAttempt()
  captured = { kind: 'token', token: check.token, returnTo: attempt.returnTo }
  return true
}

/** Takes Moodle's answer out of the address, or from the worker, and checks it. Only acts on the
 * callback route, and on the page the worker opens for it. */
export async function captureRedirect(location: Location = window.location) {
  let { hash, search } = location
  if (location.pathname === keptPath) {
    const kept = await keptAnswer().catch(() => null)
    // Without the answer the student came back with nothing: the app says so (`CampusVirtualConnect`).
    window.history.replaceState(null, '', kept === null ? '/profile' : callbackPath)
    if (kept === null) return
    hash = kept
    search = ''
  } else if (location.pathname !== callbackPath) return
  else if (hash || search) window.history.replaceState(null, '', callbackPath)
  const answer = answerIn({ hash, search })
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
