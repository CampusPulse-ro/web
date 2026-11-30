/**
 * The saved copy of the query cache (#52): what the student last loaded is kept in this browser,
 * so a warm start shows it at once and a bad connection (or UPT Wi-Fi, whose firewall blocks our
 * API) still shows it. As on mobile (`mobile/src/api/queryClient.ts`): only the roots below are
 * saved, a copy expires after a week, and a `CACHE_SHAPE` in the buster throws away a copy whose
 * shape is out of date.
 *
 * Per account: the buster carries the account id, so a copy is only ever read back for the account
 * that saved it, and signing out removes it (`forgetSavedCache`). Tokens are never in the query
 * cache, so they are never in the copy.
 */
import type { Query } from '@tanstack/react-query'
import {
  persistQueryClient,
  type PersistedClient,
  type Persister,
} from '@tanstack/react-query-persist-client'
import { OFFLINE_FOR_MS, queryClient } from './queryClient'

/** Bump when the data of a saved query changes shape, so an old copy is never read. */
const CACHE_SHAPE = 1
/** The query roots worth having offline: the account, its deadlines, and later the timetable. */
const SAVED_ROOTS = new Set(['me', 'semester', 'timetable', 'rooms'])
const storageKey = 'campuspulse.queryCache'
/** Changes are written at most this often. */
const writeDelayMs = 1000

/**
 * A localStorage persister with one rule the stock ones lack: a write only lands for the account
 * being saved now. Their delayed write could land after a sign-out and put that account's data
 * back; here a sign-out drops the pending write, and a copy of another account is never written.
 */
let activeBuster: string | null = null
let pending: PersistedClient | null = null
let timer: number | null = null

function writePending() {
  if (timer !== null) window.clearTimeout(timer)
  timer = null
  const client = pending
  pending = null
  if (!client || client.buster !== activeBuster) return
  try {
    localStorage.setItem(storageKey, JSON.stringify(client))
  } catch {
    // Storage full or blocked: there's no saved copy, the app works as before.
  }
}

const persister: Persister = {
  persistClient(client) {
    pending = client
    timer ??= window.setTimeout(writePending, writeDelayMs)
  },
  restoreClient() {
    try {
      const raw = localStorage.getItem(storageKey)
      return raw ? (JSON.parse(raw) as PersistedClient) : undefined
    } catch {
      return undefined
    }
  },
  removeClient() {
    pending = null
    if (timer !== null) window.clearTimeout(timer)
    timer = null
    try {
      localStorage.removeItem(storageKey)
    } catch {
      // Storage blocked: nothing was saved.
    }
  },
}

// The last second of changes is written before the tab goes away.
if (typeof window !== 'undefined') window.addEventListener('pagehide', writePending)

let stopSaving: (() => void) | null = null
let restored: Promise<void> = Promise.resolve()

/**
 * Restores this account's saved copy (another account's is thrown away) and keeps saving from
 * now on. Resolves once the copy is in the cache.
 */
export function keepCacheFor(userId: string): Promise<void> {
  const buster = `${CACHE_SHAPE}:${userId}`
  if (buster === activeBuster && stopSaving) return restored
  stopSaving?.()
  activeBuster = buster
  const [stop, restore] = persistQueryClient({
    queryClient,
    persister,
    buster,
    maxAge: OFFLINE_FOR_MS,
    dehydrateOptions: {
      shouldDehydrateQuery: (query: Query) =>
        query.state.status === 'success' && SAVED_ROOTS.has(String(query.queryKey[0])),
      shouldDehydrateMutation: () => false,
    },
  })
  stopSaving = stop
  restored = restore.catch(() => undefined) // a broken copy is removed; start without it
  return restored
}

/** Stops saving and removes the saved copy (sign-out, or the session ended). */
export function forgetSavedCache(): void {
  stopSaving?.()
  stopSaving = null
  activeBuster = null
  persister.removeClient()
}
