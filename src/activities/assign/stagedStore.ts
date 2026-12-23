import type { StagedFile } from './staging'

/**
 * The hand-in staging area on this device (`courses-ux/05` §5.3, "Kept on this device"): the files
 * a student collected for an assignment, the handed-in files they took out and the text being
 * written, in IndexedDB, so a reload or a closed tab finds them again. For one account at a time:
 * another account's are removed first, and sign-out removes them all (`forgetStagedStore`).
 * Nothing here leaves the device. When IndexedDB is unavailable (blocked, private modes), the
 * staging area lives as long as the page, as before.
 */

const DB = 'campuspulse-staging'
const STORE = 'stages'
/** Staged work nobody came back to for this long is dropped. */
const MAX_AGE = 30 * 86_400_000

export interface StoredStage {
  cmid: number
  owner: string
  files: StagedFile[]
  text: string | null
  /** Not in what an older version stored. */
  textBase?: string | null
  textAside?: string | null
  removed: string[]
  savedAt: number
}

let owner: string | null = null
let db: Promise<IDBDatabase | null> | null = null

function open(): Promise<IDBDatabase | null> {
  if (db) return db
  db = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB, 1)
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'cmid' })
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return db
}

function done(request: IDBRequest | IDBTransaction): Promise<void> {
  return new Promise((resolve) => {
    if (request instanceof IDBTransaction) {
      request.oncomplete = () => resolve()
      request.onerror = () => resolve()
      request.onabort = () => resolve()
    } else {
      request.onsuccess = () => resolve()
      request.onerror = () => resolve()
    }
  })
}

/** Everything stored here. */
export async function storedStages(): Promise<StoredStage[]> {
  const database = await open()
  if (!database) return []
  return new Promise<StoredStage[]>((resolve) => {
    try {
      const request = database.transaction(STORE).objectStore(STORE).getAll()
      request.onsuccess = () => resolve(request.result as StoredStage[])
      request.onerror = () => resolve([])
    } catch {
      resolve([])
    }
  })
}

/**
 * The account signed in: its stored stages, if any (older ones dropped); another account's are
 * removed. Resolves to what to restore.
 */
export async function stagedFor(userId: string): Promise<StoredStage[]> {
  owner = userId
  const database = await open()
  if (!database) return []
  const all = await storedStages()
  const now = Date.now()
  const keep = all.filter((stage) => stage.owner === userId && now - stage.savedAt < MAX_AGE)
  if (keep.length < all.length) {
    try {
      const transaction = database.transaction(STORE, 'readwrite')
      const store = transaction.objectStore(STORE)
      for (const stage of all) if (!keep.includes(stage)) store.delete(stage.cmid)
      await done(transaction)
    } catch {
      // Left for the next time.
    }
  }
  return keep
}

/** Keeps (or, when empty, removes) one assignment's staging area for the account signed in. */
export async function storeStage(stage: Omit<StoredStage, 'owner' | 'savedAt'>) {
  if (!owner) return
  const database = await open()
  if (!database) return
  const empty =
    stage.files.length === 0 &&
    stage.text === null &&
    !stage.textAside &&
    stage.removed.length === 0
  try {
    const transaction = database.transaction(STORE, 'readwrite')
    const store = transaction.objectStore(STORE)
    if (empty) store.delete(stage.cmid)
    else store.put({ ...stage, owner, savedAt: Date.now() } satisfies StoredStage)
    await done(transaction)
  } catch {
    // Quota or a blocked store: the staging area still lives for the page.
  }
}

/** Removes every stored staging area (sign-out). */
export async function forgetStagedStore() {
  owner = null
  const database = await open()
  if (!database) return
  try {
    const transaction = database.transaction(STORE, 'readwrite')
    transaction.objectStore(STORE).clear()
    await done(transaction)
  } catch {
    // Nothing more to do.
  }
}
