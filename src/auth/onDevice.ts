/**
 * What this browser keeps for the account signed in (`campuspulse.*` in its storage, the files and
 * hand-ins it holds), and when that goes:
 *
 * - **The student signs out** (or the account is gone): all of it, except the language.
 * - **The session ends by itself:** what they hadn't sent stays, and how they had arranged the app,
 *   under a note of whose it is. Only that account gets it back; someone else signing in here, or a
 *   month, removes it (`session.ts`).
 *
 * By the names' start and not by a list of names: a new one is forgotten without anyone thinking of it.
 */
import { forgetStaging } from '../activities/assign/staging'
import { stopAttempts } from '../activities/quiz/keeping'
import { forgetKept } from '../activities/quiz/waiting'
import { forgetDeviceFiles } from '../files/device'

const PREFIX = 'campuspulse.'
const NOTE = 'campuspulse.keptFor'
/** Not an account's, or `session.ts`'s own to write and remove. */
const NEVER = new Set(['campuspulse.language', 'campuspulse.session'])
/** Work not sent yet; then the account's arrangement and answers, each under its own id. */
const KEPT = [
  'campuspulse.draft.',
  'campuspulse.outbox.',
  'campuspulse.quiz.',
  'campuspulse.questionnaire.',
  'campuspulse.workspace.',
  'campuspulse.panels.',
  'campuspulse.coursesOpen.',
  'campuspulse.linkUptNudgeDismissed.',
  'campuspulse.personalEmailPrompt.',
  // A sign-in with UPT that is on its way (this tab only).
  'campuspulse.uptRedirectIntent',
]
/** Unsent work nobody came back to for this long is removed. */
const KEEP_FOR_MS = 30 * 86_400_000

/** Removes what `goes` says from one of the browser's stores; whether there was any. */
function sweep(store: () => Storage, goes: (key: string) => boolean): boolean {
  try {
    const keys = Object.keys(store()).filter(
      (key) => key.startsWith(PREFIX) && !NEVER.has(key) && goes(key),
    )
    for (const key of keys) store().removeItem(key)
    return keys.length > 0
  } catch {
    return false // Storage blocked: nothing was kept.
  }
}

/** Removes everything kept for the account. Done at once, but for the files and hand-ins. */
export async function forgetAccount(): Promise<void> {
  // First these: they write that there's nothing any more.
  const done = Promise.all([forgetStaging(), forgetDeviceFiles()])
  // An attempt still running on the page keeps and sends nothing any more.
  stopAttempts()
  forgetKept()
  sweep(
    () => localStorage,
    () => true,
  )
  sweep(
    () => sessionStorage,
    () => true,
  )
  await done
}

/** The session ended by itself: keeps what wasn't sent for `userId` and removes the rest. */
export function keepUnsentFor(userId: string) {
  const goes = (key: string) => key !== NOTE && !KEPT.some((start) => key.startsWith(start))
  void forgetDeviceFiles()
  sweep(() => localStorage, goes)
  sweep(() => sessionStorage, goes)
  try {
    localStorage.setItem(NOTE, JSON.stringify({ userId, since: Date.now() }))
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/** The account whose unsent work waits here for its next sign-in, if any. */
export function unsentKeptFor(): string | null {
  try {
    const note = JSON.parse(localStorage.getItem(NOTE) ?? 'null') as {
      userId?: unknown
      since?: unknown
    } | null
    if (typeof note?.userId !== 'string' || typeof note.since !== 'number') return null
    return Date.now() - note.since < KEEP_FOR_MS ? note.userId : null
  } catch {
    return null
  }
}

/** That account is signed in again: the work is its own as before. */
export function unsentClaimed() {
  try {
    localStorage.removeItem(NOTE)
  } catch {
    // Nothing kept.
  }
}

/** A page opened with nobody signed in: removes what a sign-out left behind (a tab that was closed
 * before it had finished, an older version of the app). */
export function forgetLeftovers() {
  if (unsentKeptFor() !== null) return
  if (
    sweep(
      () => localStorage,
      () => true,
    )
  )
    void forgetAccount()
}
