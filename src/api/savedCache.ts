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
import { onlineManager, type Query } from '@tanstack/react-query'
import {
  persistQueryClientRestore,
  persistQueryClientSave,
  persistQueryClientSubscribe,
  type PersistedClient,
  type Persister,
} from '@tanstack/react-query-persist-client'
import { OFFLINE_FOR_MS, queryClient } from './queryClient'

/** Bump when the data of a saved query changes shape, so an old copy is never read. */
const CACHE_SHAPE = 1
/** The query roots worth having offline: the account, its deadlines, its Campus Virtual connection
 * (never the token: the API doesn't give it back), and later the timetable. */
const SAVED_ROOTS = new Set(['me', 'semester', 'timetable', 'rooms', 'campusVirtual'])
const storageKey = 'campuspulse.queryCache'
/** Changes are written at most this often. */
const writeDelayMs = 1000

/**
 * A localStorage persister with one rule the stock ones lack: a write only lands for the account
 * being saved now. Their delayed write could land after a sign-out and put that account's data
 * back; here a sign-out drops the pending write, and a copy of another account is never written.
 */
let activeBuster: string | null = null
/** Whether the account being saved is still the one signed in on this device (any tab). */
let stillSignedIn: () => boolean = () => false
let pending: PersistedClient | null = null
let timer: number | null = null

/** The most the copy may take, in characters. A browser gives a site about five million for all it
 * keeps this way, and what the student is writing needs its place there too. */
const MOST = 3_500_000
/** Small, and what the first screens show: these go last. */
const KEPT_LONGEST = new Set(['me', 'semester', 'timetable'])

/**
 * The copy as text of at most `most` characters: when all of it is longer, without what was loaded
 * longest ago. Past its place the browser refuses the whole copy, and an old one would stay.
 */
export function copyWithin(client: PersistedClient, most: number): string {
  const whole = JSON.stringify(client)
  if (whole.length <= most) return whole
  const { queries } = client.clientState
  const late = (query: (typeof queries)[number]) =>
    KEPT_LONGEST.has(String(query.queryKey[0])) ? Infinity : query.state.dataUpdatedAt
  let left =
    most - JSON.stringify({ ...client, clientState: { mutations: [], queries: [] } }).length
  const kept = new Set<unknown>()
  for (const query of [...queries].sort((a, b) =>
    late(b) > late(a) ? 1 : late(b) < late(a) ? -1 : 0,
  )) {
    left -= JSON.stringify(query).length + 1
    if (left < 0) break
    kept.add(query)
  }
  return JSON.stringify({
    ...client,
    clientState: { ...client.clientState, queries: queries.filter((query) => kept.has(query)) },
  })
}

/** Writes the copy, a smaller one where the browser has less place than that. */
function writeCopy(client: PersistedClient) {
  for (let most = MOST; most > 50_000; most /= 2) {
    try {
      localStorage.setItem(storageKey, copyWithin(client, most))
      return
    } catch {
      // Full: the older half goes. Blocked: none of them is written, and the app works as before.
    }
  }
}

function writePending() {
  if (timer !== null) window.clearTimeout(timer)
  timer = null
  const client = pending
  pending = null
  // Another tab may have signed out (or in as someone else) a moment ago, before this tab heard.
  if (!client || client.buster !== activeBuster || !stillSignedIn()) return
  writeCopy(client)
}

/** The saved copy, or undefined when there is none or it can't be read. */
function readCopy(): PersistedClient | undefined {
  try {
    const raw = localStorage.getItem(storageKey)
    return raw ? (JSON.parse(raw) as PersistedClient) : undefined
  } catch {
    return undefined
  }
}

const persister: Persister = {
  persistClient(client) {
    pending = client
    timer ??= window.setTimeout(writePending, writeDelayMs)
  },
  restoreClient: readCopy,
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

// TanStack Query assumes it starts online and only listens for changes; a tab that starts with no
// connection then fetches and errors instead of showing the saved data as offline.
if (typeof navigator !== 'undefined' && navigator.onLine === false) onlineManager.setOnline(false)

let stopSaving: (() => void) | null = null
let restored: Promise<void> = Promise.resolve()

/** A saved query is kept while it has data, also after a refetch failed (offline keeps that
 * data on screen), and only for a week after it was last loaded. */
function worthSaving(query: Query): boolean {
  return (
    query.state.data !== undefined &&
    Date.now() - query.state.dataUpdatedAt < OFFLINE_FOR_MS &&
    SAVED_ROOTS.has(String(query.queryKey[0]))
  )
}

/**
 * Restores this account's saved copy (another account's is thrown away) and keeps saving from
 * now on, while `signedIn()` says the account is still the one signed in. Resolves once the copy
 * is in the cache.
 */
export function keepCacheFor(userId: string, signedIn: () => boolean): Promise<void> {
  const buster = `${CACHE_SHAPE}:${userId}`
  stillSignedIn = signedIn
  if (buster === activeBuster && stopSaving) return restored
  stopSaving?.()
  activeBuster = buster
  const options = {
    queryClient,
    persister,
    buster,
    maxAge: OFFLINE_FOR_MS,
    // A copy saved more than a week ago is dropped on restore; a query loaded more than a week ago
    // isn't saved (`worthSaving`), so re-saving can't keep old data alive.
    dehydrateOptions: {
      shouldDehydrateQuery: worthSaving,
      shouldDehydrateMutation: () => false,
    },
  }
  // Restore, then save on every change, as `persistQueryClient` does, with two differences:
  // saving starts even when the restore fails (a copy that won't load into the cache, which it
  // then removes), and what is in the cache is saved at once unless the restore brought in this
  // account's own copy. The subscription only sees later changes, so the account a sign-in just
  // put in the cache would otherwise wait for some other change to be saved (#71). A copy that
  // can't be read at all is left alone by the restore and written over by that first save.
  // With its own copy restored (a new tab), saving at once would only write over what another
  // tab saved meanwhile.
  const copy = readCopy()
  const ownCopy = copy?.buster === buster && Date.now() - copy.timestamp < OFFLINE_FOR_MS
  let stopped = false
  let unsubscribe: (() => void) | null = null
  stopSaving = () => {
    stopped = true
    unsubscribe?.()
  }
  let restoreFailed = false
  restored = persistQueryClientRestore(options)
    .catch(() => {
      restoreFailed = true
    })
    .then(() => {
      if (stopped) return
      unsubscribe = persistQueryClientSubscribe(options)
      if (!ownCopy || restoreFailed) return persistQueryClientSave(options)
    })
    .catch((err: unknown) => {
      // Not saving means no offline copy, silently: say so while developing.
      if (import.meta.env.DEV) console.warn('Saving the cache for offline use failed', err)
    })
  return restored
}

/** The account whose copy is being saved, if any. */
export function savedCacheOwner(): string | null {
  return activeBuster?.slice(activeBuster.indexOf(':') + 1) ?? null
}

/** Stops saving, leaving the copy where it is (another tab signed in as someone else: it's theirs). */
export function stopSavingCache(): void {
  stopSaving?.()
  stopSaving = null
  activeBuster = null
  pending = null
}

/** Stops saving and removes the saved copy (sign-out, or the session ended). */
export function forgetSavedCache(): void {
  stopSavingCache()
  persister.removeClient()
}
