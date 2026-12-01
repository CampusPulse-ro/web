/**
 * The "where should we send your sign-in codes?" card (#74): offered after a sign-in that made the
 * account with a UPT email (`isNew && user.emailIsUpt`), because UPT's Outlook files our codes as
 * Junk. Per account, in this browser: `pending` until the student dismisses it (then it stays
 * dismissed) or the email stops being a UPT one. Kept free of React; `usePersonalEmailPrompt` reads it.
 */
import { useSyncExternalStore } from 'react'

const keyFor = (userId: string) => `campuspulse.personalEmailPrompt.${userId}`
const listeners = new Set<() => void>()

function read(userId: string): string | null {
  try {
    return localStorage.getItem(keyFor(userId))
  } catch {
    return null
  }
}

function write(userId: string, value: 'pending' | 'dismissed') {
  try {
    localStorage.setItem(keyFor(userId), value)
  } catch {
    // Storage blocked: the card simply isn't offered.
  }
  for (const listener of listeners) listener()
}

/** A sign-in just made this account with a UPT email: offer the card (unless dismissed before). */
export function offerPersonalEmail(userId: string) {
  if (read(userId) !== 'dismissed') write(userId, 'pending')
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key?.startsWith('campuspulse.personalEmailPrompt.')) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** Whether to show the card for this account now, and how to dismiss it for good. */
export function usePersonalEmailPrompt(user: { id: string; emailIsUpt: boolean } | null) {
  const state = useSyncExternalStore(subscribe, () => (user ? read(user.id) : null))
  return {
    show: user !== null && user.emailIsUpt && state === 'pending',
    dismiss: () => {
      if (user) write(user.id, 'dismissed')
    },
  }
}

/** The email was changed (from the card or the account page): the card has done its job. */
export function settlePersonalEmail(userId: string) {
  if (read(userId) === 'pending') write(userId, 'dismissed')
}
