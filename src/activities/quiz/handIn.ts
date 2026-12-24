import { onlineManager } from '@tanstack/react-query'
import { signedInAgain } from '../../api/client'
import { asksToConnect, isSignedOut } from './attemptApi'

/** What is going on with an attempt whose time ran out: being handed in, or waiting for the connection, or
 * for the student to connect Campus Virtual, or to sign in, again. */
export type HandingIn = 'ending' | 'offline' | 'reconnect' | 'signIn'

/** How long to wait after a failed try to end an attempt: longer each time, then every 15 s. */
const PAUSES_MS = [1000, 2000, 4000, 8000, 15_000]

export interface Steps<Finished> {
  /** Ends the attempt with the answers that wait. */
  finish: () => Promise<Finished>
  /** After a failure, what is known of the attempt; `extended`: it got more time. */
  look: () => Promise<'running' | 'extended' | 'overdue' | Finished>
  /** Whether asking again is pointless: the student signed out, or the attempt is gone. */
  hopeless: (error: unknown) => boolean
  /** The session ended by itself: the answers wait for the student to sign in again. */
  isSignedOut: (error: unknown) => boolean
  signedInAgain: () => Promise<void>
  /** Campus Virtual takes nothing until the student has connected again, perhaps in another tab. */
  asksToConnect: (error: unknown) => boolean
  isOnline: () => boolean
  backOnline: () => Promise<void>
  pause: (ms: number) => Promise<void>
  say: (how: HandingIn) => void
}

/** The steps that are the same wherever an attempt is handed in from. */
export const inThisBrowser = {
  asksToConnect,
  isSignedOut,
  signedInAgain,
  isOnline: () => onlineManager.isOnline(),
  backOnline: () =>
    new Promise<void>((resolve) => {
      const stop = onlineManager.subscribe((online) => {
        if (!online) return
        stop()
        resolve()
      })
    }),
  pause: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
}

/** Done when the student leaves the page or turns to another tab: what runs here may stop any moment. */
export function leaving(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') resolve()
    }
    window.addEventListener('pagehide', () => resolve(), { signal })
    document.addEventListener('visibilitychange', onHide, { signal })
  })
}

/**
 * Waits `ms` for other devices to hand the attempt in first (`othersFirst`), but no longer than the
 * student stays on the page, or until `hurry`. `news`: what the quiz says of the attempt meanwhile (over,
 * more time) ends the wait, and is the answer; null: nothing new, this browser goes now.
 */
export async function letOthersGo<News>(
  ms: number,
  news: () => Promise<News | null>,
  hurry?: AbortSignal,
): Promise<News | null> {
  if (ms <= 0 || hurry?.aborted) return null
  const over = new AbortController()
  const never = new Promise<never>(() => undefined)
  const none = () => null
  try {
    return await Promise.race([
      inThisBrowser.pause(ms).then(none),
      leaving(over.signal).then(none),
      new Promise<null>((resolve) =>
        hurry?.addEventListener('abort', () => resolve(null), { signal: over.signal }),
      ),
      news().then(
        (found) => found ?? never,
        () => never,
      ),
    ])
  } finally {
    over.abort()
  }
}

/**
 * Time ran out: ends the attempt, and keeps at it until Campus Virtual says how it ended. One failure
 * is no reason to stop (a gateway error, a save that was still on its way): in a quiz with a grace
 * period nobody else hands the attempt in. Offline, it waits for the connection.
 */
export async function handIn<Finished>(
  steps: Steps<Finished>,
): Promise<Finished | 'overdue' | 'extended' | 'gone'> {
  let connected = true
  for (let tries = 0; ; tries++) {
    if (!steps.isOnline()) {
      steps.say('offline')
      await steps.backOnline()
    }
    if (connected) steps.say('ending')
    try {
      return await steps.finish()
    } catch (error) {
      if (steps.hopeless(error)) return 'gone'
      if (steps.isSignedOut(error)) {
        steps.say('signIn')
        await steps.signedInAgain()
        continue
      }
      connected = !steps.asksToConnect(error)
      if (!connected) steps.say('reconnect')
    }
    if (!steps.isOnline()) continue
    try {
      const now = await steps.look()
      if (now !== 'running') return now
    } catch (error) {
      if (steps.hopeless(error)) return 'gone'
    }
    await steps.pause(PAUSES_MS[Math.min(tries, PAUSES_MS.length - 1)])
  }
}
