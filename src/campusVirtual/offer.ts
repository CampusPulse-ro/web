/**
 * Campus Virtual connects right after a UPT sign-in or link (#133): the student has just said yes
 * to their UPT account, and the Microsoft session is fresh, so Campus Virtual's launch passes
 * through it without asking anything. The auth code marks the moment (`offerAfterUpt`);
 * `CampusVirtualOffer`, inside the app's frame, starts the connect once it knows Campus Virtual
 * isn't connected. Memory only: it is about this page load's sign-in.
 */
import { useSyncExternalStore } from 'react'

/** Past this, the Microsoft session isn't "just used" any more, and the moment has passed (a
 * sign-in on a page outside the app, the account-deletion page, reaches the app later). */
const offerLifetimeMs = 2 * 60_000

/** When the UPT sign-in or link happened, while its offer waits. */
let pendingSince: number | null = null
const listeners = new Set<() => void>()

function set(value: number | null) {
  pendingSince = value
  for (const listener of listeners) listener()
}

/** A "Continue with UPT" sign-in or a UPT link just succeeded. */
export function offerAfterUpt() {
  set(Date.now())
}

/** The offer was made, or isn't needed (connected already, a browser that can't connect). */
export function settleOffer() {
  if (pendingSince !== null) set(null)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** When the offer waiting to be made was asked for, or null. */
export function useOfferPending(): number | null {
  return useSyncExternalStore(subscribe, () => pendingSince)
}

/** An offer asked for this long ago is still worth making. */
export function offerStillFresh(since: number): boolean {
  return Date.now() - since < offerLifetimeMs
}
