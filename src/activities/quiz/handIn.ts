import { onlineManager } from '@tanstack/react-query'
import { asksToConnect } from './attemptApi'

/** What is going on with an attempt whose time ran out: being handed in, or waiting for the connection, or
 * for the student to connect Campus Virtual again. */
export type HandingIn = 'ending' | 'offline' | 'reconnect'

/** How long to wait after a failed try to end an attempt: longer each time, then every 15 s. */
const PAUSES_MS = [1000, 2000, 4000, 8000, 15_000]

export interface Steps<Finished> {
  /** Ends the attempt with the answers that wait. */
  finish: () => Promise<Finished>
  /** After a failure, what is known of the attempt; `extended`: it got more time. */
  look: () => Promise<'running' | 'extended' | 'overdue' | Finished>
  /** Whether asking again is pointless: signed out, or the attempt is gone. */
  hopeless: (error: unknown) => boolean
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
