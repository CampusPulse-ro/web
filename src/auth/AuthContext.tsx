import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Me } from '../api/client'
import { offerAfterUpt } from '../campusVirtual/offer'
import { AuthContext } from './context'
import {
  forgetMicrosoft,
  microsoftAccessToken,
  prepareMicrosoft,
  redirectOutcome,
  redirectPending,
  type UptIntent,
} from './msal'
import { authProblem } from './problems'
import {
  clearSignedOutReason,
  getSessionState,
  resumeSession,
  signOut as endSession,
  startSession,
  updateUser,
  useSession,
} from './session'
import type { AuthContextValue, UptChoice, UptLink, UptOutcome } from './types'
import { linkMicrosoft, signInWithMicrosoft } from './uptAccount'

/**
 * Signs in with a UPT Entra access token: the API answers with our own tokens, or (the student
 * unlinked this UPT account from an account before) asks whether to reconnect it or start anew.
 * Microsoft's cache is cleared at once either way; only the token itself stays in memory while
 * that question is open. Signed in, the app connects Campus Virtual while the Microsoft session
 * is fresh (`campusVirtual/offer.ts`).
 */
async function exchange(accessToken: string): Promise<UptChoice | null> {
  void forgetMicrosoft()
  const result = await signInWithMicrosoft(accessToken)
  if (result.kind === 'previouslyLinked') return { accessToken, emailHint: result.emailHint }
  await startSession(result.tokens)
  offerAfterUpt()
  return null
}

/** The account has UPT linked now: it shows everywhere, and Campus Virtual connects, as after a UPT
 * sign-in. */
function linked(me: Me) {
  updateUser(me)
  offerAfterUpt()
}

/** Links the UPT account of an Entra access token to the signed-in account; answers the link when it
 * waits for a code (`LinkUptCode`). */
async function link(accessToken: string): Promise<UptLink | null> {
  try {
    const answer = await linkMicrosoft(accessToken)
    if ('emailHint' in answer) return answer
    linked(answer)
    return null
  } finally {
    void forgetMicrosoft()
  }
}

/** How the Microsoft step ended: what to say, and the reconnect question or the link that waits for a
 * code, if there is one. */
interface Finished {
  outcome: UptOutcome | null
  choice?: UptChoice | null
  link?: UptLink | null
}

/** Runs the Microsoft step's own work for `intent`: a sign-in, or linking to this account. */
async function finish(intent: UptIntent, accessToken: string): Promise<Finished> {
  if (intent === 'sign-in') return { outcome: null, choice: await exchange(accessToken) }
  return linkIfSignedIn(intent, accessToken)
}

async function linkIfSignedIn(intent: UptIntent, accessToken: string): Promise<Finished> {
  const status = getSessionState().status
  if (status !== 'signedIn') {
    void forgetMicrosoft()
    // Showing the saved account while the session can't be resumed: say why nothing happened.
    return {
      outcome: status === 'signedOut' ? null : { intent, problem: { code: 'unreachable' } },
    }
  }
  const waiting = await link(accessToken)
  return waiting ? { outcome: null, link: waiting } : { outcome: { intent, problem: null } }
}

/**
 * What the page load itself has to finish, once, whatever React re-mounts: resume the stored
 * session, and finish a redirect sign-in or link Microsoft just returned from (or report its error).
 */
let pageLoad: Promise<Finished> | null = null

async function settlePageLoad(): Promise<Finished> {
  const nothing: Finished = { outcome: null }
  const resumed = resumeSession()
  const redirect = await redirectOutcome()
  await resumed
  if (!redirect) return nothing
  if (redirect.error) {
    return { outcome: { intent: redirect.intent, problem: authProblem(redirect.error) } }
  }
  if (!redirect.result) return nothing
  try {
    return await finish(redirect.intent, redirect.result.accessToken)
  } catch (err) {
    return { outcome: { intent: redirect.intent, problem: authProblem(err) } }
  }
}

/** A redirect sign-in coming back with this page load: MSAL starts on it now, as the app's code
 * runs, not when React gets to it (and never in idle time). */
const returning = redirectPending()
if (returning) void redirectOutcome()

/** The app's own session (`useAuth`), and the Microsoft step (UPT sign-in or link). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const session = useSession()
  const [pageLoadSettled, setPageLoadSettled] = useState(false)
  // `waiting`: the Microsoft window is open (the button stays usable: if the student closed the
  // window, starting again is the way out). `busy`: our API is finishing, or the page is on its
  // way to Microsoft.
  const [uptWaiting, setUptWaiting] = useState<UptIntent | null>(null)
  const [uptBusy, setUptBusy] = useState(false)
  const busy = useRef(false)
  const attempt = useRef(0)
  const [uptOutcome, setUptOutcome] = useState<UptOutcome | null>(null)
  const [uptChoice, setUptChoice] = useState<UptChoice | null>(null)
  const [uptLink, setUptLink] = useState<UptLink | null>(null)

  // Signed out (the sign-in screen offers UPT) or UPT not linked yet (Today and Profile offer
  // it): MSAL loads ahead of the click, when the browser has a moment.
  const mayOfferMicrosoft =
    session.status === 'signedOut' || (session.status === 'signedIn' && !session.user.uptLinked)
  useEffect(() => {
    if (pageLoadSettled && mayOfferMicrosoft) prepareMicrosoft()
  }, [pageLoadSettled, mayOfferMicrosoft])

  useEffect(() => {
    pageLoad ??= settlePageLoad()
    void pageLoad.then(({ outcome, choice, link }) => {
      if (outcome) setUptOutcome(outcome)
      if (choice) setUptChoice(choice)
      if (link) setUptLink(link)
      setPageLoadSettled(true)
    })
  }, [])

  const runUpt = useCallback(async (intent: UptIntent) => {
    if (busy.current) return
    // A newer attempt (the student started again) replaces this one; only the latest one counts.
    const mine = ++attempt.current
    const current = () => mine === attempt.current
    setUptWaiting(intent)
    setUptOutcome(null)
    setUptChoice(null)
    setUptLink(null)
    clearSignedOutReason()
    try {
      const token = await microsoftAccessToken(intent)
      if (!current()) return
      setUptWaiting(null)
      if (token.kind === 'cancelled') return
      busy.current = true
      setUptBusy(true)
      // On its way to Microsoft: stay busy until the page goes.
      if (token.kind === 'redirecting') return
      try {
        const { outcome, choice, link } = await finish(intent, token.accessToken)
        if (outcome) setUptOutcome(outcome)
        if (choice) setUptChoice(choice)
        if (link) setUptLink(link)
      } finally {
        busy.current = false
        setUptBusy(false)
      }
    } catch (err) {
      if (!current()) return
      setUptWaiting(null)
      setUptOutcome({ intent, problem: authProblem(err) })
    }
  }, [])

  const signInWithUpt = useCallback(() => runUpt('sign-in'), [runUpt])
  const linkUpt = useCallback(() => runUpt('link'), [runUpt])

  // Signing out forgets our tokens on this device and revokes the session. It doesn't end the
  // student's Microsoft session, which would also sign them out of Outlook, Teams and every other
  // UPT app.
  const signOut = useCallback(async () => {
    setUptOutcome(null)
    setUptChoice(null)
    setUptLink(null)
    void forgetMicrosoft()
    await endSession()
  }, [])

  const retryResume = useCallback(() => void resumeSession(), [])
  // Drops the Microsoft token kept for the reconnect question.
  const closeUptChoice = useCallback(() => setUptChoice(null), [])
  const endUptLink = useCallback((error: unknown = null, me?: Me) => {
    setUptLink(null)
    void forgetMicrosoft()
    if (me) linked(me)
    if (me || error) setUptOutcome({ intent: 'link', problem: error ? authProblem(error) : null })
  }, [])
  const clearUptOutcome = useCallback(() => setUptOutcome(null), [])

  const value = useMemo<AuthContextValue>(() => {
    // While resuming or offline, the saved copy of the account stands in (`savedCache.ts`).
    const user = session.status === 'signedOut' ? null : session.user
    return {
      status: session.status,
      isAuthenticated: user !== null,
      isLoading: session.status === 'loading' || (!pageLoadSettled && user === null),
      user,
      signedOutReason: session.status === 'signedOut' ? session.reason : null,
      // MSAL finishing a redirect at startup also blocks starting another.
      uptBusy: uptBusy || (returning && !pageLoadSettled),
      uptWaiting,
      uptOutcome,
      uptChoice,
      closeUptChoice,
      uptLink,
      endUptLink,
      signInWithUpt,
      linkUpt,
      signOut,
      retryResume,
      clearUptOutcome,
      clearSignedOutReason,
    }
  }, [
    session,
    pageLoadSettled,
    uptBusy,
    uptWaiting,
    uptOutcome,
    uptChoice,
    closeUptChoice,
    uptLink,
    endUptLink,
    signInWithUpt,
    linkUpt,
    signOut,
    retryResume,
    clearUptOutcome,
  ])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
