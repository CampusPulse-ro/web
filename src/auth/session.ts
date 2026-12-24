/**
 * The CampusPulse session: our own tokens, from `/auth/*` (api README, "Sign-in").
 *
 * - The **refresh token** lives in localStorage, so the session survives closing the tab. It
 *   rotates on every refresh, and the API treats a rotated token shown again as theft. So every
 *   tab reads it from storage (never from memory) and refreshes only while holding one lock
 *   shared by all tabs (`navigator.locks`): two tabs never send the same token.
 * - The **access token** (15 minutes) stays in this tab's memory and is refreshed shortly before it
 *   expires, or once after the API refuses it.
 * - Other tabs follow along through `storage` events: signing out in one signs out all; signing
 *   in in one signs in the others.
 * - What the browser keeps for the account goes when the student signs out, and the page loads
 *   anew; when the session ends by itself, what they hadn't sent waits for them (`onDevice.ts`).
 *
 * Kept free of React: `useSession()` reads it through `useSyncExternalStore`.
 */
import { useSyncExternalStore } from 'react'
import { api, sessionBegan, setSessionHooks, type Me, type TokenResponse } from '../api/client'
import { queryClient } from '../api/queryClient'
import { offerPersonalEmail } from './personalEmailState'
import { forgetSavedCache, keepCacheFor, savedCacheOwner, stopSavingCache } from '../api/savedCache'
import { deviceFilesFor } from '../files/device'
import { forgetFileLinks } from '../files/links'
import { anySending } from '../activities/assign/send'
import { restoreStaging } from '../activities/assign/staging'
import { freshPage } from './freshPage'
import {
  forgetAccount,
  forgetLeftovers,
  keepUnsentFor,
  unsentClaimed,
  unsentKeptFor,
} from './onDevice'

/** Why the student was signed out; the sign-in card says so. */
export type SignedOutReason = 'sessionExpired' | 'accountGone' | 'accountDeleted'

/**
 * While a stored session is resumed, or can't be because the API doesn't answer, `user` is the
 * account's saved copy when this browser has one (`savedCache.ts`): the app shows the saved data
 * at once instead of a spinner, and offline instead of an error.
 */
export type SessionState =
  /** A stored session is being resumed (page load). */
  | { status: 'loading'; user: Me | null }
  | { status: 'signedIn'; user: Me }
  | { status: 'signedOut'; reason: SignedOutReason | null }
  /** A stored session exists, but the API can't be reached to resume it. */
  | { status: 'unreachable'; user: Me | null }

interface StoredSession {
  refreshToken: string
  userId: string
}

const storageKey = 'campuspulse.session'
const lockName = 'campuspulse.session'
/** Refresh this long before the access token expires, so a request never carries a dying one. */
const refreshMarginMs = 60_000

// ---------------------------------------------------------------------------------------------
// Storage. If localStorage is blocked (some private modes), the session lasts for this tab only.

let memoryOnly: StoredSession | null = null

function readStored(): StoredSession | null {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw === null) return null
    const value: unknown = JSON.parse(raw)
    if (
      typeof value === 'object' &&
      value !== null &&
      'refreshToken' in value &&
      'userId' in value &&
      typeof value.refreshToken === 'string' &&
      typeof value.userId === 'string'
    ) {
      return { refreshToken: value.refreshToken, userId: value.userId }
    }
    return null
  } catch {
    return memoryOnly
  }
}

function writeStored(value: StoredSession | null) {
  memoryOnly = value
  try {
    if (value) localStorage.setItem(storageKey, JSON.stringify(value))
    else localStorage.removeItem(storageKey)
  } catch {
    // Storage blocked: memoryOnly keeps it for this tab.
  }
}

/** Whether a page loaded anew would find the session. */
function isStored(): boolean {
  try {
    return localStorage.getItem(storageKey) !== null
  } catch {
    return false
  }
}

/** Runs `task` while holding the lock every tab of this site shares (or plainly, without locks). */
function withLock<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && 'locks' in navigator) {
    return navigator.locks.request(lockName, task) as Promise<T>
  }
  return task()
}

// ---------------------------------------------------------------------------------------------
// State.

/** Why the session ended, kept over loading the page anew. */
const reasonKey = 'campuspulse.signedOutReason'

function takeReason(): SignedOutReason | null {
  try {
    const reason = sessionStorage.getItem(reasonKey)
    sessionStorage.removeItem(reasonKey)
    return reason === 'accountGone' || reason === 'accountDeleted' ? reason : null
  } catch {
    return null
  }
}

let state: SessionState = readStored()
  ? { status: 'loading', user: null }
  : { status: 'signedOut', reason: takeReason() }
let access: { token: string; expiresAt: number } | null = null
/** Bumped whenever the session starts or ends here, so an answer for an older one is dropped. */
let generation = 0
const listeners = new Set<() => void>()
/** Whose things this page may still hold in memory (receipts, comments being written): anyone else
 * gets a page of their own. `'left'`: they signed out, so anyone does. */
let pageOf: string | null = null
const LEFT = 'left'

function setState(next: SessionState) {
  state = next
  for (const listener of listeners) listener()
}

/** The account shown now: signed in, or its saved copy while resuming or offline. */
function currentUser(): Me | null {
  return state.status === 'signedOut' ? null : state.user
}

function currentUserId(): string | null {
  return currentUser()?.id ?? null
}

const meKey = ['me'] as const

/** Saves this account's data while it is the one signed in on this device (and keeps only its
 * copies of Campus Virtual files). */
function keepCache(userId: string): Promise<void> {
  void deviceFilesFor(userId)
  void restoreStaging(userId)
  return keepCacheFor(userId, () => readStored()?.userId === userId)
}

/** The saved copy of this account, if the restored cache holds one. */
function savedUser(userId: string): Me | null {
  const saved = queryClient.getQueryData<Me>(meKey)
  return saved?.id === userId ? saved : null
}

/**
 * Before the first render: puts this browser's saved copy of the stored account into the cache
 * and shows that account while its session resumes, so a warm start renders at once.
 */
export async function restoreSavedSession(): Promise<void> {
  const stored = readStored()
  if (!stored) return forgetLeftovers()
  pageOf = stored.userId
  await keepCache(stored.userId)
  if (state.status === 'loading' && !state.user && readStored()?.userId === stored.userId) {
    setState({ status: 'loading', user: savedUser(stored.userId) })
  }
}

/** How long a token is valid, from its own claims (`exp - iat`), so a wrong device clock can't
 * make it look expired; the answer's `accessTokenExpiresAt` if the token can't be read. */
function lifetimeMs(tokens: TokenResponse): number {
  try {
    const payload = tokens.accessToken.split('.')[1] ?? ''
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    const claims: unknown = JSON.parse(json)
    if (
      typeof claims === 'object' &&
      claims !== null &&
      'exp' in claims &&
      'iat' in claims &&
      typeof claims.exp === 'number' &&
      typeof claims.iat === 'number' &&
      claims.exp > claims.iat
    ) {
      return (claims.exp - claims.iat) * 1000
    }
  } catch {
    // fall through
  }
  return Math.max(0, Date.parse(tokens.accessTokenExpiresAt) - Date.now())
}

/** Takes a TokenResponse (sign-in or refresh) as this tab's session. */
function adopt(tokens: TokenResponse) {
  // Never show another account's data. The cache holds the shown account's, or (resuming, before
  // its saved copy had an account entry) the one whose saved copy was restored.
  const cacheFor = currentUserId() ?? savedCacheOwner()
  if (cacheFor !== tokens.user.id) queryClient.clear()
  pageOf = tokens.user.id
  unsentClaimed()
  void keepCache(tokens.user.id)
  queryClient.setQueryData(meKey, tokens.user)
  writeStored({ refreshToken: tokens.refreshToken, userId: tokens.user.id })
  access = { token: tokens.accessToken, expiresAt: Date.now() + lifetimeMs(tokens) }
  setState({ status: 'signedIn', user: tokens.user })
  sessionBegan()
}

/**
 * Ends the session in this tab. `expired`: it ended by itself, so what the student hadn't sent
 * stays for them, in this page too. Otherwise nothing of the account stays; the promise is done
 * when that's so.
 */
function endHere(reason: SignedOutReason | null, expired: string | null): Promise<void> {
  generation += 1
  access = null
  // Stop saving first, so clearing the cache can't write an empty copy back.
  forgetSavedCache()
  queryClient.clear()
  forgetFileLinks() // they name the account
  let forgotten = Promise.resolve()
  if (expired !== null) keepUnsentFor(expired)
  else {
    pageOf = LEFT
    forgotten = forgetAccount()
  }
  setState({ status: 'signedOut', reason })
  return forgotten
}

/** The account is gone, or the student ended this session (from another device): nothing of it stays here. */
async function endForGood(reason: SignedOutReason | null) {
  writeStored(null)
  const started = Date.now()
  await endHere(reason, null)
  leavePage(reason, started)
}

/** The API doesn't know the session any more, though nobody signed out. */
function expire(userId: string) {
  // First the note of whose the work is, then the session: other tabs look for it when that goes.
  void endHere('sessionExpired', userId)
  writeStored(null)
}

/** Another tab ended the session, one way or the other. */
async function endedElsewhere() {
  if (state.status === 'signedOut') return
  const kept = unsentKeptFor()
  if (kept !== null) return void endHere('sessionExpired', kept)
  await endHere(null, null)
  leavePage(null, Date.now())
}

/** Signing out this fast, nobody has started to sign in on the page yet. */
const soonMs = 2000

/**
 * After a sign-out: a page of its own for whoever is next, since this one may still hold what the
 * student was writing. Not in the middle of someone's sign-in (a sign-out that took long), nor while
 * a hand-in is still on its way: the next sign-in loads it then (`startSession`).
 */
function leavePage(reason: SignedOutReason | null, since: number) {
  if (state.status !== 'signedOut' || Date.now() - since > soonMs || anySending()) return
  try {
    if (reason) sessionStorage.setItem(reasonKey, reason)
  } catch {
    // Storage blocked: the sign-in card just doesn't say why.
  }
  freshPage('/sign-in')
}

// ---------------------------------------------------------------------------------------------
// Refreshing.

type RefreshOutcome = 'ok' | 'signedOut' | 'unreachable'

let inFlight: Promise<RefreshOutcome> | null = null
let retryTimer: number | null = null

/** One refresh at a time in this tab (shared by every caller), and one at a time across tabs. */
function refresh(): Promise<RefreshOutcome> {
  if (!inFlight) {
    inFlight = (async () => {
      // An answer for a session that ended or changed meanwhile is dropped; ask again for the new one.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const outcome = await withLock(refreshHoldingLock)
        if (outcome !== 'stale') return outcome
      }
      return 'unreachable' as const
    })().finally(() => {
      inFlight = null
    })
    void inFlight.then(retrySoonIfUnreachable)
  }
  return inFlight
}

/**
 * The server may have rotated the token even though its answer never arrived (the connection
 * dropped). It accepts the old token again for one minute after that, so try once more well
 * within it, rather than at the next request, which may come too late and end the session.
 * Once per failure: a retry that fails too doesn't schedule another.
 */
function retrySoonIfUnreachable(outcome: RefreshOutcome) {
  if (outcome !== 'unreachable' || retryTimer !== null || typeof window === 'undefined') return
  retryTimer = window.setTimeout(() => {
    const needed = readStored() && !(access && access.expiresAt - Date.now() > refreshMarginMs)
    void (needed ? refresh() : Promise.resolve()).finally(() => {
      retryTimer = null
    })
  }, 5000)
}

async function refreshHoldingLock(): Promise<RefreshOutcome | 'stale'> {
  const startedIn = generation
  // Read under the lock: another tab may have rotated it while this one waited.
  const stored = readStored()
  if (!stored) {
    void endedElsewhere()
    return 'signedOut'
  }

  let result
  try {
    result = await api.POST('/auth/refresh', { body: { refreshToken: stored.refreshToken } })
  } catch {
    return 'unreachable'
  }
  // Signed out, or in again, here while the answer was on its way: it belongs to an old session.
  if (generation !== startedIn) return 'stale'

  if (result.response.ok && result.data) {
    adopt(result.data)
    return 'ok'
  }
  if (result.response.status === 401) {
    if (result.error?.type === 'session-ended') void endForGood(null)
    else expire(stored.userId)
    return 'signedOut'
  }
  return 'unreachable' // 429, 5xx: the session may well be fine; try again later
}

/** A new access token now, for a call that needs one that says which session it belongs to
 * (`session-unknown`): one from before the API wrote that in lasts up to 15 minutes. */
export async function renewAccess(): Promise<void> {
  access = null
  await refresh()
}

/** Resumes the stored session (page load, or another tab signed in). */
let resuming: Promise<void> | null = null

export function resumeSession(): Promise<void> {
  resuming ??= (async () => {
    const stored = readStored()
    if (!stored) return
    const shown = () => currentUser() ?? savedUser(stored.userId)
    if (state.status !== 'signedIn') setState({ status: 'loading', user: shown() })
    const outcome = await refresh()
    if (outcome === 'unreachable' && state.status !== 'signedIn') {
      setState({ status: 'unreachable', user: shown() })
    }
  })().finally(() => {
    resuming = null
  })
  return resuming
}

/** Thrown into a request when no token can be had right now (the API is unreachable). */
export class SessionUnavailableError extends Error {
  constructor() {
    super('The session could not be renewed right now.')
    this.name = 'SessionUnavailableError'
  }
}

async function accessToken(): Promise<string | null> {
  if (access && access.expiresAt - Date.now() > refreshMarginMs) return access.token
  if (!readStored()) return null
  const outcome = await refresh()
  if (outcome === 'ok') return currentAccessToken()
  if (outcome === 'unreachable') {
    // Not expired yet: use it rather than fail the request.
    if (access && access.expiresAt > Date.now()) return access.token
    throw new SessionUnavailableError()
  }
  return null
}

async function replaceRejected(rejected: string): Promise<string | null> {
  // Another request already replaced it: use the new one.
  if (access && access.token !== rejected && access.expiresAt - Date.now() > refreshMarginMs) {
    return access.token
  }
  access = null
  const outcome = await refresh()
  return outcome === 'ok' ? currentAccessToken() : null
}

/** Read through a function: TypeScript would otherwise keep `access` narrowed across the await. */
function currentAccessToken(): string | null {
  return access?.token ?? null
}

setSessionHooks({
  accessToken,
  replaceRejected,
  sessionRefused: () => {
    const stored = readStored()
    const userId = stored?.userId ?? currentUserId()
    if (userId === null) return
    expire(userId)
    if (stored) void revoke(stored.refreshToken)
  },
  accountGone: (token) => {
    // A late answer for whoever was signed in before says nothing about the one who is now.
    if (state.status === 'signedIn' && access?.token === token) void endForGood('accountGone')
  },
})

// ---------------------------------------------------------------------------------------------
// Starting and ending.

/** A sign-in succeeded (`/auth/email/verify` or `/auth/microsoft`): this is the session now. */
export async function startSession(tokens: TokenResponse): Promise<void> {
  const userId = tokens.user.id
  const others = pageOf !== null && pageOf !== userId
  const kept = unsentKeptFor()
  if (others || (kept !== null && kept !== userId)) void forgetAccount()
  // Made just now with a UPT email: suggest a personal address for the codes (#74).
  if (tokens.isNew && tokens.user.emailIsUpt) offerPersonalEmail(tokens.user.id)
  generation += 1
  // Under the lock, so a refresh of an older session in another tab can't write over it.
  await withLock(async () => {
    if (others) writeStored({ refreshToken: tokens.refreshToken, userId })
    // The page is someone else's: a new one takes the session over (unless it can't be stored).
    if (others && isStored()) freshPage('/today')
    else adopt(tokens)
  })
}

/** Asks the API to end the session. `keepalive`: the page may go before the answer. */
async function revoke(refreshToken: string) {
  try {
    await api.POST('/auth/sign-out', { body: { refreshToken }, keepalive: true })
  } catch {
    // Unreachable: the token is gone from this device anyway.
  }
}

let signingOut: Promise<void> | null = null
const inAMoment = () => new Promise<void>((resolve) => setTimeout(resolve, soonMs / 2))

/**
 * Signs out on this device: the screen changes and the stored token is forgotten at once, since the
 * lock may be held as long as the API takes to answer a refresh, and the student may close the
 * browser. Then, under the lock, a token that refresh wrote back is forgotten too, and the API asked
 * to revoke the session, best effort: unreachable, it's forgotten here all the same. Last, the page
 * loads anew.
 */
export function signOut(): Promise<void> {
  const before = readStored()
  const started = Date.now()
  writeStored(null)
  const forgotten = endHere(null, null)
  signingOut ??= (async () => {
    const refreshToken = await withLock(async () => {
      const newer = readStored() // this session's, if another tab rotated its token meanwhile
      writeStored(null)
      return (newer ?? before)?.refreshToken ?? null
    })
    await Promise.race([
      Promise.all([forgotten, refreshToken ? revoke(refreshToken) : null]),
      inAMoment(),
    ])
  })().finally(() => {
    signingOut = null
    leavePage(null, started)
  })
  return signingOut
}

/** The account was deleted (`DELETE /me` answered 204): its sessions are gone server-side too. */
export function accountDeleted() {
  void endForGood('accountDeleted')
}

/** A newer copy of the account (`GET /me`, linking UPT). */
export function updateUser(user: Me) {
  if (state.status === 'signedIn' && state.user.id === user.id) {
    queryClient.setQueryData(meKey, user)
    setState({ status: 'signedIn', user })
  }
}

/** Drops the "why you were signed out" message once it has been read. */
export function clearSignedOutReason() {
  if (state.status === 'signedOut' && state.reason) setState({ status: 'signedOut', reason: null })
}

/** The session stored in this browser may be another one than the page's: follows it. */
function followStored() {
  const stored = readStored()
  if (!stored) {
    void endedElsewhere()
    return
  }
  // The page may still hold someone else's things.
  if (pageOf !== null && pageOf !== stored.userId) return freshPage('/today')
  // Signed in, maybe as someone else, in another tab: take that session (with a token of our own).
  if (stored.userId !== currentUserId()) {
    generation += 1
    access = null
    // Not the account shown so far: drop its data (the saved copy is the other tab's now) and
    // show none until the new session is resumed.
    stopSavingCache()
    queryClient.clear()
    if (state.status !== 'signedOut') setState({ status: 'loading', user: null })
    void resumeSession()
    return
  }
  // The same account's token rotated in another tab, which reached the API: if this one
  // couldn't, try again now. Otherwise nothing to do, the next refresh reads it.
  if (state.status === 'unreachable') void resumeSession()
}

if (typeof window !== 'undefined') {
  // Other tabs write the same key, and `storage` fires here (never in the tab that wrote it).
  window.addEventListener('storage', (event) => {
    if ((event.key === storageKey || event.key === null) && !signingOut) followStored()
  })
  // Back can show a page as it was left, which heard of nothing meanwhile.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) followStored()
  })
}

// Back online with a session that couldn't be resumed: try again now.
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (state.status === 'unreachable') void resumeSession()
  })
}

// ---------------------------------------------------------------------------------------------
// React.

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSession(): SessionState {
  return useSyncExternalStore(subscribe, () => state)
}

/** The session as it is now (outside React). */
export function getSessionState(): SessionState {
  return state
}
